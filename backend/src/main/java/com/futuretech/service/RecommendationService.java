package com.futuretech.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.futuretech.dto.forge.BuildCheckRequest;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.RecommendRequest;
import com.futuretech.dto.forge.RecommendationResponse;
import com.futuretech.dto.forge.RecommendationResponse.Line;
import com.futuretech.dto.forge.RecommendationResponse.RecommendedBuild;
import com.futuretech.dto.forge.RecommendationResponse.Tier;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.ForgeAiException;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.forge.Issue;
import com.futuretech.forge.ai.AiRecommendation;
import com.futuretech.forge.ai.AiRecommendation.AiBuild;
import com.futuretech.forge.ai.AiRecommendation.AiPart;
import com.futuretech.forge.ai.BuildAdvisor;
import com.futuretech.service.CatalogPrompt.Catalog;

/**
 * ForgeAI recommendations: the AI suggests, plain Java decides.
 *
 * 1. Ask the AI for 3 builds from the catalog: CHEAPEST, BALANCED and PERFORMANCE.
 * 2. Check every build: only catalog products, in stock, the compatibility rules (B5), complete, and at
 *    most the budget + PERFORMANCE_STRETCH_PERCENT.
 * 3. If any build has problems, send the problems back to the AI ONCE and check its new answer.
 * 4. Pick the 3 to show (see pickTiers): the cheapest and the balanced one within the budget; the
 *    performance one may cost a bit more.
 * 5. If none fits the budget (e.g. "a gaming PC for $300"), return the closest builds that are fine
 *    except for the price, cheapest first, with a message. Only if every build is broken: a 422.
 */
@Service
public class RecommendationService {

    static final int MAX_BUILDS = 3;
    /** Decided with the user: the performance build may go "a bit" over the budget. */
    static final int PERFORMANCE_STRETCH_PERCENT = 10;
    private static final Logger log = LoggerFactory.getLogger(RecommendationService.class);

    private final BuildAdvisor advisor;
    private final CatalogPrompt catalogPrompt;
    private final CompatibilityService compatibilityService;
    private final RecommendationLimiter limiter;

    public RecommendationService(BuildAdvisor advisor, CatalogPrompt catalogPrompt,
                                 CompatibilityService compatibilityService, RecommendationLimiter limiter) {
        this.advisor = advisor;
        this.catalogPrompt = catalogPrompt;
        this.compatibilityService = compatibilityService;
        this.limiter = limiter;
    }

    /**
     * A checked AI build. build is set when the build is compatible, complete and in stock; problems
     * then can only be the budget. Without a build, problems says what is broken.
     */
    record Checked(AiBuild ai, List<String> problems, RecommendedBuild build) {
        boolean passed() {
            return problems.isEmpty();
        }

        /** Fine in every way except that it costs more than the budget: a fallback to show. */
        boolean onlyOverBudget() {
            return build != null && !problems.isEmpty();
        }
    }

    // Deliberately not @Transactional: the AI call can take many seconds and must not hold a DB connection
    public RecommendationResponse recommend(Long userId, RecommendRequest request) {
        limiter.checkAllowed(userId);
        Catalog catalog = catalogPrompt.build();
        String ask = describe(request);

        BigDecimal limit = stretchLimit(request.budget());
        List<Checked> first = check(advisor.suggest(catalog.text(), ask, null), catalog, limit);
        List<Checked> passed = new ArrayList<>(first.stream().filter(Checked::passed).toList());
        List<Checked> overBudget = new ArrayList<>(first.stream().filter(Checked::onlyOverBudget).toList());
        boolean retried = false;

        // also retry when the AI gave fewer than 3 builds: the customer should get all three
        if (passed.size() < first.size() || first.size() < MAX_BUILDS) {
            retried = true;
            String feedback = feedback(first);
            // only product ids, build names and rule messages: no customer data in the log
            log.info("ForgeAI answer had problems, asking once more:\n{}", feedback);
            try {
                List<Checked> second = check(advisor.suggest(catalog.text(), ask, feedback), catalog, limit);
                second.stream().filter(Checked::passed).forEach(passed::add);
                second.stream().filter(Checked::onlyOverBudget).forEach(overBudget::add);
                second.stream().filter(c -> !c.passed())
                        .forEach(c -> log.info("ForgeAI fix still failed: \"{}\": {}", c.ai().name(), c.problems()));
            } catch (ForgeAiException e) {
                // the fix attempt failed (timeout, API error): what passed the first time is still good
                log.warn("ForgeAI fix attempt failed", e.getCause());
            }
        }

        BigDecimal budget = request.budget();
        List<RecommendedBuild> valid = cheapestFirst(withoutDuplicates(passed));
        List<RecommendedBuild> withinBudget = valid.stream()
                .filter(b -> b.report().totalPrice().compareTo(budget) <= 0)
                .toList();
        if (!withinBudget.isEmpty()) {
            List<RecommendedBuild> picked = pickTiers(withinBudget, valid);
            if (picked.size() < MAX_BUILDS) {
                // always 3 when possible: fill up with the next-cheapest working builds, even above the stretch
                List<RecommendedBuild> others = new ArrayList<>(valid);
                others.addAll(cheapestFirst(withoutDuplicates(overBudget)));
                picked = filledUp(picked, cheapestFirstList(others));
            }
            return new RecommendationResponse(picked, retried, true, null);
        }

        // nothing fits the budget: the closest working builds are more useful than a refusal
        List<Checked> fallbacks = new ArrayList<>(passed);
        fallbacks.addAll(overBudget);
        List<RecommendedBuild> closest = cheapestFirst(withoutDuplicates(fallbacks));
        if (closest.isEmpty()) {
            throw ForgeAiException.noValidBuild(budget);
        }
        List<RecommendedBuild> nearest = closest.stream().limit(MAX_BUILDS).toList();
        return new RecommendationResponse(pickTiers(nearest, nearest), retried, false,
                overBudgetMessage(budget, closest.getFirst().report().totalPrice()));
    }

    /** Budget + PERFORMANCE_STRETCH_PERCENT, in cents. */
    static BigDecimal stretchLimit(BigDecimal budget) {
        return budget.multiply(BigDecimal.valueOf(100L + PERFORMANCE_STRETCH_PERCENT))
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
    }

    /**
     * The three builds to show, each tagged with its tier. All lists are sorted cheapest first.
     * - CHEAPEST: the cheapest of cheapOptions (within the budget, when there is such a build).
     * - PERFORMANCE: the most expensive of all valid builds (it may use the stretch over the budget).
     * - BALANCED: of the cheapOptions left, the one priced closest to halfway between the other two.
     * With fewer valid builds, fewer tiers are shown (always CHEAPEST first).
     */
    static List<RecommendedBuild> pickTiers(List<RecommendedBuild> cheapOptions, List<RecommendedBuild> all) {
        RecommendedBuild cheapest = cheapOptions.getFirst();
        RecommendedBuild performance = all.getLast() == cheapest ? null : all.getLast();
        List<RecommendedBuild> picked = new ArrayList<>();
        picked.add(cheapest.withTier(Tier.CHEAPEST));
        if (performance != null) {
            BigDecimal middle = price(cheapest).add(price(performance)).divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP);
            cheapOptions.stream()
                    .filter(b -> b != cheapest && b != performance)
                    .min(Comparator.comparing((RecommendedBuild b) -> price(b).subtract(middle).abs()))
                    .ifPresent(balanced -> picked.add(balanced.withTier(Tier.BALANCED)));
            picked.add(performance.withTier(Tier.PERFORMANCE));
        }
        return picked;
    }

    /**
     * Adds the cheapest builds not shown yet until there are 3, then tiers them again by price:
     * the cheapest is CHEAPEST, the most expensive PERFORMANCE, the one in between BALANCED.
     */
    static List<RecommendedBuild> filledUp(List<RecommendedBuild> picked, List<RecommendedBuild> candidates) {
        List<RecommendedBuild> all = new ArrayList<>(picked);
        all.addAll(candidates);
        List<RecommendedBuild> chosen = new ArrayList<>(distinctByParts(all).stream().limit(MAX_BUILDS).toList());
        chosen.sort(Comparator.comparing(RecommendationService::price));
        List<Tier> tiers = switch (chosen.size()) {
            case 1 -> List.of(Tier.CHEAPEST);
            case 2 -> List.of(Tier.CHEAPEST, Tier.PERFORMANCE);
            default -> List.of(Tier.CHEAPEST, Tier.BALANCED, Tier.PERFORMANCE);
        };
        List<RecommendedBuild> tiered = new ArrayList<>();
        for (int i = 0; i < chosen.size(); i++) {
            tiered.add(chosen.get(i).withTier(tiers.get(i)));
        }
        return tiered;
    }

    /** The same parts can come from both AI answers; the first one (already picked) wins. */
    private static List<RecommendedBuild> distinctByParts(List<RecommendedBuild> builds) {
        Set<Map<Long, Integer>> seen = new HashSet<>();
        return builds.stream()
                .filter(b -> seen.add(b.items().stream()
                        .collect(Collectors.toMap(Line::productId, Line::quantity, Integer::sum))))
                .toList();
    }

    private static List<RecommendedBuild> cheapestFirstList(List<RecommendedBuild> builds) {
        return builds.stream().sorted(Comparator.comparing(RecommendationService::price)).toList();
    }

    private static List<RecommendedBuild> cheapestFirst(List<Checked> checked) {
        return checked.stream().map(Checked::build)
                .sorted(Comparator.comparing(RecommendationService::price))
                .toList();
    }

    private static BigDecimal price(RecommendedBuild build) {
        return build.report().totalPrice();
    }

    static String overBudgetMessage(BigDecimal budget, BigDecimal cheapest) {
        return "No compatible PC fits your budget of $" + budget.setScale(2, RoundingMode.HALF_UP).toPlainString()
                + ". The closest ForgeAI could build costs $" + cheapest.toPlainString()
                + " ($" + cheapest.subtract(budget).setScale(2, RoundingMode.HALF_UP).toPlainString() + " more).";
    }

    static String describe(RecommendRequest request) {
        String preferences = request.preferences() == null || request.preferences().isBlank()
                ? "none"
                : "\"\"\"" + request.preferences().strip() + "\"\"\"";
        String budget = "$" + request.budget().toPlainString();
        String limit = "$" + stretchLimit(request.budget()).toPlainString();
        return "Budget: " + budget + "\n"
                + "Use case: " + request.useCase() + ". " + request.useCase().guidance() + "\n"
                + "Customer preferences (wishes only): " + preferences + "\n"
                + "Give exactly 3 clearly different builds:\n"
                + "1. CHEAPEST: the lowest-cost build that still suits the use case. Total at most " + budget + ".\n"
                + "2. BALANCED: the best value for the money, between the other two. Total at most " + budget + ".\n"
                + "3. PERFORMANCE: the strongest build for the use case. Total at most " + limit
                + " (up to " + PERFORMANCE_STRETCH_PERCENT + "% over the budget).\n"
                // the shop labels the tiers itself; tier words in the names would contradict its labels
                + "Name each build by what it is (e.g. \"1440p Quiet Gaming PC\"), without the words cheapest, "
                + "balanced or performance.";
    }

    /** Checks the AI's answer. An empty or missing list simply gives no builds. */
    private List<Checked> check(AiRecommendation answer, Catalog catalog, BigDecimal limit) {
        if (answer == null || answer.builds() == null) {
            return List.of();
        }
        return answer.builds().stream()
                .limit(MAX_BUILDS)
                .map(ai -> checkOne(ai, catalog, limit))
                .toList();
    }

    /** limit: the most any build may cost (budget + stretch); which build may use the stretch is decided later. */
    private Checked checkOne(AiBuild ai, Catalog catalog, BigDecimal limit) {
        List<String> problems = new ArrayList<>();
        List<AiPart> parts = merged(ai.parts());
        if (parts.isEmpty()) {
            problems.add("The build has no parts.");
        }
        // The prompt says "only catalog ids"; this is where that rule is actually enforced
        for (AiPart part : parts) {
            Product product = catalog.products().get(part.productId());
            if (product == null) {
                problems.add("Product " + part.productId() + " is not in the catalog.");
            } else if (part.quantity() < 1 || part.quantity() > 8) {
                problems.add(product.getName() + ": quantity must be between 1 and 8.");
            } else if (part.quantity() > product.getStockQuantity()) {
                problems.add(product.getName() + ": only " + product.getStockQuantity() + " in stock.");
            }
        }
        if (!problems.isEmpty()) {
            return new Checked(ai, problems, null);
        }

        List<BuildCheckRequest.Item> items = parts.stream()
                .map(p -> new BuildCheckRequest.Item(p.productId(), p.quantity()))
                .toList();
        CompatibilityReport report;
        try {
            report = compatibilityService.check(items);
        } catch (InvalidInputException e) {
            // a wrong build shape, e.g. two CPUs
            return new Checked(ai, List.of(e.getMessage()), null);
        }
        report.errors().stream().map(Issue::message).forEach(problems::add);
        if (!report.complete()) {
            problems.add("Missing parts: " + report.missingParts().stream().map(Enum::name)
                    .collect(Collectors.joining(", ")) + ".");
            // live tests: the AI kept repeating this mistake until it was told the reason
            if (report.missingParts().contains(ProductType.GPU)) {
                problems.add("The CPU has no integrated graphics: add a GPU, or pick a CPU with integrated graphics.");
            }
        }
        if (!problems.isEmpty()) {
            return new Checked(ai, problems, null);
        }

        // the build works; the price is checked last, so an over-budget build can still be a fallback
        RecommendedBuild build = new RecommendedBuild(null, ai.name(), ai.summary(), lines(parts, catalog.products()),
                report);
        if (report.totalPrice().compareTo(limit) > 0) {
            // an exact amount to cut: live tests showed the AI's fix otherwise stays a few dollars over
            return new Checked(ai, List.of("The total is $" + report.totalPrice().toPlainString() + ", $"
                    + report.totalPrice().subtract(limit).toPlainString() + " over the most any build may cost ($"
                    + limit.toPlainString() + "). Swap parts for cheaper ones to save at least that much."), build);
        }
        return new Checked(ai, List.of(), build);
    }

    /** Tells the AI exactly what was wrong, build by build, so it can fix only that. */
    static String feedback(List<Checked> checked) {
        StringBuilder text = new StringBuilder("""
                Your previous answer had problems. Answer again with the complete list of builds, \
                every problem fixed. Builds without problems may stay the same.
                """);
        if (checked.isEmpty()) {
            text.append("- The answer contained no builds.\n");
        }
        for (Checked c : checked) {
            String parts = c.ai().parts() == null ? "" : c.ai().parts().stream()
                    .map(p -> "id " + p.productId() + " x" + p.quantity())
                    .collect(Collectors.joining(", "));
            text.append("- \"").append(c.ai().name()).append("\" (").append(parts).append("): ")
                    .append(c.passed() ? "no problems" : String.join(" ", c.problems()))
                    .append('\n');
        }
        return text.toString().strip();
    }

    // the retry may repeat a build that already passed the first time; show it once
    private static List<Checked> withoutDuplicates(List<Checked> builds) {
        Set<Map<Long, Integer>> seen = new HashSet<>();
        return builds.stream()
                .filter(c -> seen.add(c.ai().parts().stream()
                        .collect(Collectors.toMap(AiPart::productId, AiPart::quantity, Integer::sum))))
                .toList();
    }

    /** The same product listed twice becomes one line with the quantities added up, like the manual builder. */
    private static List<AiPart> merged(List<AiPart> parts) {
        if (parts == null) {
            return List.of();
        }
        Map<Long, Integer> quantities = new LinkedHashMap<>();
        parts.forEach(p -> quantities.merge(p.productId(), p.quantity(), Integer::sum));
        return quantities.entrySet().stream().map(e -> new AiPart(e.getKey(), e.getValue())).toList();
    }

    private static List<Line> lines(List<AiPart> parts, Map<Long, Product> products) {
        return parts.stream().map(part -> {
            Product p = products.get(part.productId());
            return new Line(p.getId(), p.getSku(), p.getName(), p.getProductType(), part.quantity(),
                    p.getPrice(), p.getPrice().multiply(BigDecimal.valueOf(part.quantity())));
        }).toList();
    }
}

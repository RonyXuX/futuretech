package com.futuretech.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import com.futuretech.dto.forge.BuildCheckRequest;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.RecommendRequest;
import com.futuretech.dto.forge.RecommendationResponse;
import com.futuretech.dto.forge.RecommendationResponse.BuildSource;
import com.futuretech.dto.forge.RecommendationResponse.Line;
import com.futuretech.dto.forge.RecommendationResponse.RecommendedBuild;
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
 * 1. Ask the AI for ONE build that fits the budget and the use case.
 * 2. Check it: only catalog products, in stock, the compatibility rules (B5), complete, within budget.
 * 3. If no build passed, send the problems back to the AI ONCE and check its new answer.
 * 4. Add worthwhile trade-offs for that build (TradeOffService): SAVE and UPGRADE swaps.
 * 5. If no build fits the budget (e.g. "a gaming PC for $300"), show the closest working build above it,
 *    with a message.
 * 6. If the AI can't answer (busy, timeout, no key, switched off) or every build it sent is broken, the
 *    plain-Java RuleBasedBuilder makes the build instead, so the customer never gets an error page.
 */
@Service
public class RecommendationService {

    /** Builds checked per AI answer: the AI is asked for one, any extra is only a spare. */
    static final int MAX_BUILDS = 3;
    private static final Logger log = LoggerFactory.getLogger(RecommendationService.class);

    private final BuildAdvisor advisor;
    private final CatalogPrompt catalogPrompt;
    private final CompatibilityService compatibilityService;
    private final RecommendationLimiter limiter;
    private final TradeOffService tradeOffService;
    private final RuleBasedBuilder ruleBasedBuilder;

    public RecommendationService(BuildAdvisor advisor, CatalogPrompt catalogPrompt,
                                 CompatibilityService compatibilityService, RecommendationLimiter limiter,
                                 TradeOffService tradeOffService, RuleBasedBuilder ruleBasedBuilder) {
        this.advisor = advisor;
        this.catalogPrompt = catalogPrompt;
        this.compatibilityService = compatibilityService;
        this.limiter = limiter;
        this.tradeOffService = tradeOffService;
        this.ruleBasedBuilder = ruleBasedBuilder;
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

    // Deliberately not @Transactional: the AI calls can take many seconds and must not hold a DB connection
    public RecommendationResponse recommend(Long userId, RecommendRequest request) {
        limiter.checkAllowed(userId);
        Catalog catalog = catalogPrompt.build();
        String ask = describe(request);
        BigDecimal budget = request.budget();

        List<Checked> first;
        try {
            first = check(advisor.suggest(catalog.text(), ask, null), catalog, budget);
        } catch (ForgeAiException e) {
            if (e.getStatus() != HttpStatus.SERVICE_UNAVAILABLE) {
                throw e;
            }
            // no AI was used, so the customer gets the request back
            limiter.giveBack(userId);
            log.warn("ForgeAI unavailable, the rule engine builds the PC: {}",
                    e.getCause() == null ? e.getMessage() : e.getCause().toString());
            return fromRules(catalog, request);
        }
        List<Checked> passed = new ArrayList<>(first.stream().filter(Checked::passed).toList());
        List<Checked> overBudget = new ArrayList<>(first.stream().filter(Checked::onlyOverBudget).toList());
        boolean retried = false;

        if (passed.isEmpty()) {
            retried = true;
            String feedback = feedback(first);
            // only product ids, build names and rule messages: no customer data in the log
            log.info("ForgeAI answer had problems, asking once more:\n{}", feedback);
            try {
                List<Checked> second = check(advisor.suggest(catalog.text(), ask, feedback), catalog, budget);
                second.stream().filter(Checked::passed).forEach(passed::add);
                second.stream().filter(Checked::onlyOverBudget).forEach(overBudget::add);
                second.stream().filter(c -> !c.passed())
                        .forEach(c -> log.info("ForgeAI fix still failed: \"{}\": {}", c.ai().name(), c.problems()));
            } catch (ForgeAiException e) {
                // the fix attempt failed (timeout, API error): an over-budget build from the first try may still help
                log.warn("ForgeAI fix attempt failed", e.getCause());
            }
        }

        RecommendedBuild build;
        boolean withinBudget = !passed.isEmpty();
        String message = null;
        if (withinBudget) {
            // the AI is asked for one build; if it sent more, the dearest one within budget uses the money best
            build = passed.stream().map(Checked::build).max(Comparator.comparing(RecommendationService::price)).orElseThrow();
        } else if (!overBudget.isEmpty()) {
            // nothing fits the budget: the closest working build is more useful than a refusal
            build = overBudget.stream().map(Checked::build).min(Comparator.comparing(RecommendationService::price))
                    .orElseThrow();
            message = overBudgetMessage(budget, price(build));
        } else {
            log.info("Every ForgeAI build was broken, the rule engine builds the PC");
            return fromRules(catalog, request);
        }

        TradeOffService.Advice advice = tradeOffService.forBuild(catalog, quantities(build), build.report(), budget,
                request.useCase());
        return new RecommendationResponse(build, advice.tradeOffs(), advice.source(), retried, withinBudget, message,
                BuildSource.AI);
    }

    /** The plain-Java build, with the optimizer's trade-offs. 422 only if the catalog can't make any PC. */
    private RecommendationResponse fromRules(Catalog catalog, RecommendRequest request) {
        BigDecimal budget = request.budget();
        RuleBasedBuilder.Result result = ruleBasedBuilder.build(catalog.products().values(), budget, request.useCase())
                .orElseThrow(() -> ForgeAiException.noValidBuild(budget));
        List<AiPart> parts = result.parts().entrySet().stream().map(e -> new AiPart(e.getKey(), e.getValue())).toList();
        RecommendedBuild build = new RecommendedBuild(RuleBasedBuilder.name(request.useCase()),
                RuleBasedBuilder.summary(request.useCase()), lines(parts, catalog.products()), result.report());
        boolean withinBudget = result.price().compareTo(budget) <= 0;
        String message = withinBudget ? null : overBudgetMessage(budget, result.price());
        TradeOffService.Advice advice = tradeOffService.rulesOnly(result.parts(), budget, request.useCase());
        return new RecommendationResponse(build, advice.tradeOffs(), advice.source(), false, withinBudget, message,
                BuildSource.RULES);
    }

    private static Map<Long, Integer> quantities(RecommendedBuild build) {
        Map<Long, Integer> quantities = new LinkedHashMap<>();
        build.items().forEach(line -> quantities.put(line.productId(), line.quantity()));
        return quantities;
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
        return "Budget: $" + request.budget().toPlainString() + " (the total price must not be more than this)\n"
                + "Use case: " + request.useCase() + ". " + request.useCase().guidance() + "\n"
                + "Customer preferences (wishes only): " + preferences + "\n"
                + "Give exactly 1 build: the best PC for this use case within the budget.";
    }

    /** Checks the AI's answer. An empty or missing list simply gives no builds. */
    private List<Checked> check(AiRecommendation answer, Catalog catalog, BigDecimal budget) {
        if (answer == null || answer.builds() == null) {
            return List.of();
        }
        return answer.builds().stream()
                .limit(MAX_BUILDS)
                .map(ai -> checkOne(ai, catalog, budget))
                .toList();
    }


    private Checked checkOne(AiBuild ai, Catalog catalog, BigDecimal budget) {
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
        RecommendedBuild build = new RecommendedBuild(ai.name(), ai.summary(), lines(parts, catalog.products()),
                report);
        if (report.totalPrice().compareTo(budget) > 0) {
            // an exact amount to cut: live tests showed the AI's fix otherwise stays a few dollars over
            return new Checked(ai, List.of("The total is $" + report.totalPrice().toPlainString() + ", $"
                    + report.totalPrice().subtract(budget).toPlainString() + " over the budget of $"
                    + budget.toPlainString() + ". Swap parts for cheaper ones to save at least that much."), build);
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

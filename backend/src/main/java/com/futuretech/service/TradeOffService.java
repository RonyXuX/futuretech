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
import java.util.function.Function;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.futuretech.dto.forge.AdviceResponse;
import com.futuretech.dto.forge.BuildCheckRequest.Item;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.OptimizeRequest;
import com.futuretech.dto.forge.OptimizeResponse;
import com.futuretech.dto.forge.OptimizeResponse.PartInfo;
import com.futuretech.dto.forge.TradeOff;
import com.futuretech.dto.forge.TradeOff.Kind;
import com.futuretech.dto.forge.TradeOff.Source;
import com.futuretech.entity.Product;
import com.futuretech.exception.ForgeAiException;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.exception.UnprocessableException;
import com.futuretech.forge.Issue;
import com.futuretech.forge.ai.AiTradeOffs;
import com.futuretech.forge.ai.AiTradeOffs.AiTradeOff;
import com.futuretech.forge.ai.BuildAdvisor;
import com.futuretech.forge.ai.UseCase;
import com.futuretech.repository.ProductRepository;
import com.futuretech.service.CatalogPrompt.Catalog;

/**
 * ForgeAI's trade-off advice for one build: "swap this for that, almost the same performance, $X less"
 * (SAVE) and "pay $X more for this, clearly faster" (UPGRADE). Used for the AI's recommended build and
 * for builds from the manual builder.
 *
 * The AI proposes the swaps (decided with the user); plain Java decides which ones are shown. A swap
 * passes only if it replaces a part of the build with a sold, in-stock product of the same type, keeps
 * the build working (rule engine), and stays within the limits of BudgetOptimizerService:
 * SAVE loses at most 10 points (and then saves at least $40), UPGRADE costs at most 10% of the budget
 * extra for at least 8 more points. If the AI is down or none of its swaps pass, the plain-Java
 * optimizer gives the trade-offs instead, so the customer always gets advice.
 */
@Service
public class TradeOffService {

    static final int MAX_PER_KIND = 3;
    private static final Logger log = LoggerFactory.getLogger(TradeOffService.class);

    private final BuildAdvisor advisor;
    private final CompatibilityService compatibilityService;
    private final BudgetOptimizerService optimizer;
    private final ProductRepository productRepository;
    private final CatalogPrompt catalogPrompt;
    private final RecommendationLimiter limiter;

    public TradeOffService(BuildAdvisor advisor, CompatibilityService compatibilityService,
                           BudgetOptimizerService optimizer, ProductRepository productRepository,
                           CatalogPrompt catalogPrompt, RecommendationLimiter limiter) {
        this.advisor = advisor;
        this.compatibilityService = compatibilityService;
        this.optimizer = optimizer;
        this.productRepository = productRepository;
        this.catalogPrompt = catalogPrompt;
        this.limiter = limiter;
    }

    public record Advice(List<TradeOff> tradeOffs, Source source) {
    }

    /** POST /api/forge/advise: trade-offs for a build from the manual builder. */
    public AdviceResponse advise(Long userId, OptimizeRequest request) {
        CompatibilityReport report = compatibilityService.check(request.items());   // same 400s as the builder
        if (!report.compatible()) {
            throw new UnprocessableException("Fix the compatibility errors first, then ask ForgeAI for advice.",
                    report.errors().stream().map(Issue::message).toList());
        }
        // checked after the build, so a broken build doesn't use up the customer's AI requests
        limiter.checkAllowed(userId);
        Advice advice = forBuild(catalogPrompt.build(), CompatibilityService.mergeQuantities(request.items()),
                report, request.budget(), request.useCase());
        return new AdviceResponse(report.totalPrice(), report, advice.tradeOffs(), advice.source());
    }

    /**
     * Trade-offs for a build that already passed the rule engine. Never throws because of the AI.
     *
     * @param budget null: the build's own price is the budget (for the 10% upgrade limit)
     * @param useCase null: no use case was given
     */
    public Advice forBuild(Catalog catalog, Map<Long, Integer> build, CompatibilityReport report,
                           BigDecimal budget, UseCase useCase) {
        BigDecimal effectiveBudget = budget != null ? budget : report.totalPrice();
        // the build's own parts may be out of stock now (then they are missing from the catalog)
        Map<Long, Product> inBuild = productRepository.findAllById(build.keySet()).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        List<TradeOff> fromAi = List.of();
        try {
            AiTradeOffs answer = advisor.suggestTradeOffs(catalog.text(),
                    describe(build, inBuild, effectiveBudget, budget != null, useCase));
            fromAi = validate(answer, catalog, build, inBuild, report, effectiveBudget, useCase);
        } catch (ForgeAiException e) {
            log.warn("ForgeAI trade-offs unavailable, using the plain-Java optimizer: {}",
                    e.getCause() == null ? e.getMessage() : e.getCause().toString());
        }
        if (count(fromAi, Kind.SAVE) == MAX_PER_KIND && count(fromAi, Kind.UPGRADE) == MAX_PER_KIND) {
            return new Advice(fromAi, Source.AI);
        }
        // live tests: the AI often finds only one or two good swaps; the optimizer fills the empty places
        List<TradeOff> merged = filledUp(fromAi, fromOptimizer(build, useCase, effectiveBudget));
        Source source = Source.AI;
        if (fromAi.isEmpty()) {
            source = Source.RULES;
        } else if (merged.size() > fromAi.size()) {
            source = Source.AI_AND_RULES;
        }
        return new Advice(merged, source);
    }

    /** The AI's swaps first, then the optimizer's (skipping the same swap twice), up to 3 of each kind. */
    static List<TradeOff> filledUp(List<TradeOff> fromAi, List<TradeOff> fromRules) {
        List<TradeOff> result = new ArrayList<>();
        for (Kind kind : Kind.values()) {
            Set<String> seen = new HashSet<>();
            fromAi.stream().filter(t -> t.kind() == kind)
                    .forEach(t -> seen.add(t.replace().productId() + "->" + t.with().productId()));
            List<TradeOff> ofKind = new ArrayList<>(fromAi.stream().filter(t -> t.kind() == kind).toList());
            fromRules.stream()
                    .filter(t -> t.kind() == kind && seen.add(t.replace().productId() + "->" + t.with().productId()))
                    .forEach(ofKind::add);
            ofKind.stream().limit(MAX_PER_KIND).forEach(result::add);
        }
        return result;
    }

    private static long count(List<TradeOff> tradeOffs, Kind kind) {
        return tradeOffs.stream().filter(t -> t.kind() == kind).count();
    }

    /** The task for the AI: the build with its prices and scores, and what counts as worth it. */
    static String describe(Map<Long, Integer> build, Map<Long, Product> inBuild, BigDecimal budget,
                           boolean budgetGiven, UseCase useCase) {
        BigDecimal total = build.entrySet().stream()
                .map(e -> inBuild.get(e.getKey()).getPrice().multiply(BigDecimal.valueOf(e.getValue())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        StringBuilder text = new StringBuilder();
        text.append("Use case: ").append(useCase == null ? "not given" : useCase + ". " + useCase.guidance()).append('\n');
        text.append(budgetGiven ? "Budget: $" + budget.toPlainString() : "Budget: not given").append('\n');
        text.append("The build (total $").append(total.toPlainString()).append("):\n");
        build.forEach((id, quantity) -> {
            Product p = inBuild.get(id);
            text.append("- id ").append(id).append(" | ").append(p.getProductType()).append(" | ").append(p.getName())
                    .append(" | $").append(p.getPrice().toPlainString())
                    .append(" | performance ").append(p.getPerformanceScore() == null ? "-" : p.getPerformanceScore())
                    .append(" | x").append(quantity).append('\n');
        });
        String cap = BudgetOptimizerService.upgradeCap(budget).toPlainString();
        text.append("""
                Suggest swaps that are really worth it for this build. Each swap replaces ONE product of the \
                build with ONE catalog product of the SAME type, and the build must still pass every rule above.
                - SAVE (up to %d): cheaper, with almost the same performance for this use: at most %d \
                performance points lower, and then at least $%s cheaper.
                - UPGRADE (up to %d): only for the CPU, GPU, RAM or storage (the parts that make a PC faster). \
                Costs at most $%s more and gives clearly more performance for this use: at least %d \
                performance points higher.
                Fewer swaps are fine; only suggest ones a customer would be glad to hear about."""
                .formatted(MAX_PER_KIND, BudgetOptimizerService.MAX_SCORE_LOSS,
                        BudgetOptimizerService.MIN_SMALL_CUT_SAVING.toPlainString(), MAX_PER_KIND, cap,
                        BudgetOptimizerService.UPGRADE_MIN_POINTS));
        return text.toString();
    }

    /** Keeps only the AI's swaps that pass every check, at most MAX_PER_KIND of each kind, best first. */
    private List<TradeOff> validate(AiTradeOffs answer, Catalog catalog, Map<Long, Integer> build,
                                    Map<Long, Product> inBuild, CompatibilityReport report, BigDecimal budget,
                                    UseCase useCase) {
        if (answer == null || answer.tradeOffs() == null) {
            return List.of();
        }
        BigDecimal cap = BudgetOptimizerService.upgradeCap(budget);
        Set<String> seen = new HashSet<>();
        List<TradeOff> valid = new ArrayList<>();
        for (AiTradeOff t : answer.tradeOffs()) {
            String problem = problemWith(t, catalog, build, inBuild, report, cap, useCase);
            if (problem != null) {
                log.info("ForgeAI trade-off dropped ({} {} -> {}): {}", t.kind(), t.replaceProductId(),
                        t.withProductId(), problem);
            } else if (seen.add(t.replaceProductId() + "->" + t.withProductId())) {
                valid.add(toTradeOff(t, inBuild.get(t.replaceProductId()), catalog.products().get(t.withProductId()),
                        build.get(t.replaceProductId())));
            }
        }
        return bestFirst(valid);
    }

    /** null if the swap is fine, otherwise why it is dropped (for the log only). */
    private String problemWith(AiTradeOff t, Catalog catalog, Map<Long, Integer> build, Map<Long, Product> inBuild,
                               CompatibilityReport report, BigDecimal cap, UseCase useCase) {
        Product from = inBuild.get(t.replaceProductId());
        Product to = catalog.products().get(t.withProductId());
        if (t.kind() == null || from == null || to == null) {
            return "unknown kind, or a product not in the build / catalog";
        }
        if (to.getProductType() != from.getProductType() || build.containsKey(to.getId())) {
            return "not the same type, or already in the build";
        }
        int quantity = build.get(from.getId());
        if (to.getStockQuantity() < quantity || from.getPerformanceScore() == null || to.getPerformanceScore() == null) {
            return "not enough stock, or no performance score";
        }
        BigDecimal priceChange = to.getPrice().subtract(from.getPrice()).multiply(BigDecimal.valueOf(quantity));
        int scoreChange = to.getPerformanceScore() - from.getPerformanceScore();
        boolean keyPart = useCase != null && useCase.keyParts().contains(from.getProductType());
        boolean fits = switch (t.kind()) {
            case SAVE -> priceChange.signum() < 0 && (scoreChange >= 0
                    || (!keyPart && -scoreChange <= BudgetOptimizerService.MAX_SCORE_LOSS
                    && priceChange.negate().compareTo(BudgetOptimizerService.MIN_SMALL_CUT_SAVING) >= 0));
            case UPGRADE -> BudgetOptimizerService.UPGRADABLE.contains(from.getProductType())
                    && priceChange.signum() > 0 && priceChange.compareTo(cap) <= 0
                    && scoreChange >= BudgetOptimizerService.UPGRADE_MIN_POINTS;
        };
        if (!fits) {
            return "outside the limits (price change " + priceChange + ", score change " + scoreChange + ")";
        }
        return keepsWorking(withSwap(build, from.getId(), to.getId()), report) ? null : "breaks the build";
    }

    /** No errors, nothing newly missing, no more warnings than before (same rule as the optimizer). */
    private boolean keepsWorking(Map<Long, Integer> swapped, CompatibilityReport before) {
        try {
            CompatibilityReport after = compatibilityService.check(swapped.entrySet().stream()
                    .map(e -> new Item(e.getKey(), e.getValue())).toList());
            return after.compatible() && before.missingParts().containsAll(after.missingParts())
                    && after.warnings().size() <= before.warnings().size();
        } catch (InvalidInputException e) {
            return false;   // e.g. a hidden product
        }
    }

    private static Map<Long, Integer> withSwap(Map<Long, Integer> build, Long fromId, Long toId) {
        Map<Long, Integer> copy = new LinkedHashMap<>();
        build.forEach((id, quantity) -> copy.put(id.equals(fromId) ? toId : id, quantity));
        return copy;
    }

    private static TradeOff toTradeOff(AiTradeOff t, Product from, Product to, int quantity) {
        BigDecimal priceChange = to.getPrice().subtract(from.getPrice()).multiply(BigDecimal.valueOf(quantity));
        int scoreChange = to.getPerformanceScore() - from.getPerformanceScore();
        String reason = t.reason() == null || t.reason().isBlank() ? defaultReason(priceChange, scoreChange) : t.reason().strip();
        Kind kind = t.kind() == AiTradeOffs.Kind.SAVE ? Kind.SAVE : Kind.UPGRADE;
        return new TradeOff(kind, info(from), info(to), quantity, priceChange, scoreChange, reason);
    }

    /** The plain-Java fallback: the optimizer's suggestions, as trade-offs. */
    private List<TradeOff> fromOptimizer(Map<Long, Integer> build, UseCase useCase, BigDecimal budget) {
        OptimizeResponse result = optimizer.optimize(new OptimizeRequest(build.entrySet().stream()
                .map(e -> new Item(e.getKey(), e.getValue())).toList(), useCase, budget));
        return bestFirst(result.suggestions().stream()
                .map(s -> new TradeOff(s.kind() == OptimizeResponse.Kind.WORTH_UPGRADE ? Kind.UPGRADE : Kind.SAVE,
                        s.replace(), s.with(), s.quantity(), s.saving().negate(), s.scoreChange(), s.reason()))
                .toList());
    }

    /** SAVE first (most money saved first), then UPGRADE (most points per dollar first); at most 3 of each. */
    static List<TradeOff> bestFirst(List<TradeOff> tradeOffs) {
        List<TradeOff> saves = tradeOffs.stream().filter(t -> t.kind() == Kind.SAVE)
                .sorted(Comparator.comparing(TradeOff::priceChange))
                .limit(MAX_PER_KIND).toList();
        List<TradeOff> upgrades = tradeOffs.stream().filter(t -> t.kind() == Kind.UPGRADE)
                .sorted(Comparator.comparing((TradeOff t) -> BigDecimal.valueOf(t.scoreChange() * 100L)
                        .divide(t.priceChange(), 4, RoundingMode.HALF_UP)).reversed())
                .limit(MAX_PER_KIND).toList();
        List<TradeOff> all = new ArrayList<>(saves);
        all.addAll(upgrades);
        return all;
    }

    private static String defaultReason(BigDecimal priceChange, int scoreChange) {
        String money = "$" + priceChange.abs().setScale(2, RoundingMode.HALF_UP).toPlainString();
        return priceChange.signum() < 0
                ? "Saves " + money + " for " + Math.abs(scoreChange) + " performance points less."
                : scoreChange + " performance points more for " + money + " more.";
    }

    private static PartInfo info(Product p) {
        return new PartInfo(p.getId(), p.getName(), p.getProductType(), p.getPrice(), p.getPerformanceScore());
    }
}

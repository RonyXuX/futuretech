package com.futuretech.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.OptimizeRequest;
import com.futuretech.dto.forge.OptimizeResponse;
import com.futuretech.dto.forge.OptimizeResponse.Kind;
import com.futuretech.dto.forge.OptimizeResponse.Line;
import com.futuretech.dto.forge.OptimizeResponse.OptimizedBuild;
import com.futuretech.dto.forge.OptimizeResponse.PartInfo;
import com.futuretech.dto.forge.OptimizeResponse.Suggestion;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.UnprocessableException;
import com.futuretech.forge.Issue;
import com.futuretech.repository.ProductRepository;

/**
 * ForgeAI's budget optimizer: plain Java, no AI. For every part of a build it looks for a cheaper
 * product of the same type and keeps only swaps that leave the build working (rule engine from B5).
 *
 * - SAME_PERFORMANCE: cheaper, with the same or a higher performance score.
 * - SMALL_CUT: at most MAX_SCORE_LOSS points lower for at least MIN_SMALL_CUT_SAVING dollars, ranked
 *   by dollars saved per point lost. Never for the use case's key parts (e.g. the GPU for gaming).
 * - WORTH_UPGRADE: at most UPGRADE_MAX_PERCENT of the budget more for at least UPGRADE_MIN_POINTS more,
 *   ranked by points gained per dollar (decided with the user: +10% budget, +8 points), and only for
 *   the parts that make a PC faster (UPGRADABLE: CPU, GPU, RAM, storage).
 *
 * The best saving swaps are then combined into one optimized build, checked again as a whole, because
 * two swaps that work alone can clash together (e.g. a new CPU and a new motherboard).
 * This is also the fallback for TradeOffService when the AI can't give trade-offs.
 */
@Service
public class BudgetOptimizerService {

    static final int MAX_SCORE_LOSS = 10;
    static final BigDecimal MIN_SMALL_CUT_SAVING = new BigDecimal("40");
    static final int UPGRADE_MIN_POINTS = 8;
    static final int UPGRADE_MAX_PERCENT = 10;
    /** Decided with the user: only these parts make a PC faster; a pricier case or PSU scores higher but isn't faster. */
    static final Set<ProductType> UPGRADABLE = EnumSet.of(ProductType.CPU, ProductType.GPU, ProductType.RAM,
            ProductType.STORAGE);

    private final CompatibilityService compatibilityService;
    private final ProductRepository productRepository;
    private final BuildPartsLoader buildPartsLoader;

    public BudgetOptimizerService(CompatibilityService compatibilityService, ProductRepository productRepository,
                                  BuildPartsLoader buildPartsLoader) {
        this.compatibilityService = compatibilityService;
        this.productRepository = productRepository;
        this.buildPartsLoader = buildPartsLoader;
    }

    /** Replace one line of the build with another product of the same type, keeping the quantity. */
    record Swap(Product from, Product to, int quantity, Kind kind) {
        /** Negative for an upgrade (it costs more). */
        BigDecimal saving() {
            return from.getPrice().subtract(to.getPrice()).multiply(BigDecimal.valueOf(quantity));
        }

        int scoreChange() {
            return to.getPerformanceScore() - from.getPerformanceScore();
        }

        BigDecimal savingPerPointLost() {
            return saving().divide(BigDecimal.valueOf(Math.max(1, -scoreChange())), 2, RoundingMode.HALF_UP);
        }

        /** Points gained per $100 spent, so cheap big jumps come first. */
        BigDecimal pointsPerHundredDollars() {
            return BigDecimal.valueOf(scoreChange() * 100L).divide(saving().negate(), 2, RoundingMode.HALF_UP);
        }

        /** What "better" means depends on the kind: money saved, money saved per point lost, points per dollar. */
        BigDecimal value() {
            return switch (kind) {
                case SAME_PERFORMANCE -> saving();
                case SMALL_CUT -> savingPerPointLost();
                case WORTH_UPGRADE -> pointsPerHundredDollars();
            };
        }
    }

    // same-performance swaps first (nothing is lost), then the best value; on a tie the higher score
    private static final Comparator<Swap> BEST_FIRST = Comparator.comparing(Swap::kind)
            .thenComparing(Swap::value, Comparator.reverseOrder())
            .thenComparing(Swap::scoreChange, Comparator.reverseOrder());

    @Transactional(readOnly = true)
    public OptimizeResponse optimize(OptimizeRequest request) {
        CompatibilityReport current = compatibilityService.check(request.items());   // same 400s as the builder
        if (!current.compatible()) {
            throw new UnprocessableException("Fix the compatibility errors first, then optimize the build.",
                    current.errors().stream().map(Issue::message).toList());
        }

        Map<Long, Integer> build = CompatibilityService.mergeQuantities(request.items());
        Map<Long, Product> known = new HashMap<>(byId(productRepository.findAllById(build.keySet())));
        Map<ProductType, List<Product>> candidates = candidates(build.keySet().stream().map(known::get).toList());
        candidates.values().forEach(list -> list.forEach(p -> known.put(p.getId(), p)));
        buildPartsLoader.preload(known.values());

        Set<ProductType> keyParts = request.useCase() == null ? Set.of() : request.useCase().keyParts();
        BigDecimal upgradeCap = upgradeCap(request.budget() != null ? request.budget() : current.totalPrice());
        List<Swap> suggestions = new ArrayList<>();
        build.forEach((id, quantity) -> suggestions.addAll(
                bestSwapsFor(known.get(id), quantity, build, candidates, keyParts, upgradeCap, known, current)));
        suggestions.sort(BEST_FIRST);

        // the optimized build is the cheaper version: upgrades are offered, never applied for the customer
        List<Swap> savings = suggestions.stream().filter(s -> s.kind() != Kind.WORTH_UPGRADE).toList();
        return new OptimizeResponse(current.totalPrice(),
                suggestions.stream().map(BudgetOptimizerService::toSuggestion).toList(),
                combine(savings, build, known, current));
    }

    /** The most an upgrade may add: UPGRADE_MAX_PERCENT of the budget. Also used to check the AI's upgrades. */
    public static BigDecimal upgradeCap(BigDecimal budget) {
        return budget.multiply(BigDecimal.valueOf(UPGRADE_MAX_PERCENT)).divide(BigDecimal.valueOf(100), 2,
                RoundingMode.HALF_UP);
    }

    /** Sold, in-stock products with a score, of every type in the build: the only possible replacements. */
    private Map<ProductType, List<Product>> candidates(Collection<Product> inBuild) {
        Map<ProductType, List<Product>> byType = new HashMap<>();
        inBuild.stream().map(Product::getProductType).distinct().forEach(type -> byType.put(type,
                productRepository.findByProductTypeAndActiveTrue(type).stream()
                        .filter(p -> p.getStockQuantity() > 0 && p.getPerformanceScore() != null)
                        .toList()));
        return byType;
    }

    /** At most one swap of each kind for this line: the best one that keeps the build working. */
    private List<Swap> bestSwapsFor(Product from, int quantity, Map<Long, Integer> build,
                                    Map<ProductType, List<Product>> candidates, Set<ProductType> keyParts,
                                    BigDecimal upgradeCap, Map<Long, Product> known, CompatibilityReport current) {
        if (from.getPerformanceScore() == null) {
            return List.of();   // nothing to compare against
        }
        List<Swap> possible = candidates.get(from.getProductType()).stream()
                .filter(to -> !build.containsKey(to.getId()))   // e.g. the second RAM kit already in the build
                .filter(to -> to.getPrice().compareTo(from.getPrice()) != 0)
                .filter(to -> to.getStockQuantity() >= quantity)
                .filter(to -> keepsCapacity(from, to))
                .map(to -> swapOf(from, to, quantity, keyParts, upgradeCap))
                .filter(swap -> swap != null)
                .sorted(BEST_FIRST)
                .toList();

        List<Swap> best = new ArrayList<>();
        Set<Kind> found = new HashSet<>();
        // sorted best first, so the first working swap of each kind is the best one: most rule checks are skipped
        for (Swap swap : possible) {
            if (!found.contains(swap.kind())
                    && keepsWorking(withSwap(build, swap.from().getId(), swap.to().getId()), known, current)) {
                best.add(swap);
                found.add(swap.kind());
            }
        }
        return best;
    }

    /**
     * Decided with the user: a swap never makes a RAM kit or a drive smaller. The score only measures speed,
     * so a 4 TB -> 1 TB SSD looked like "the same performance". TradeOffService checks the AI's swaps with it too.
     */
    boolean keepsCapacity(Product from, Product to) {
        Integer before = buildPartsLoader.capacityGb(from);
        Integer after = buildPartsLoader.capacityGb(to);
        return before == null || after == null || after >= before;
    }

    /**
     * The one place with the limits of a worthwhile swap; TradeOffService checks the AI's swaps with it too.
     * null when the swap is no kind: the same price, too big a performance loss, too small a saving,
     * a key part, or an upgrade that costs too much, gains too little or isn't a CPU/GPU/RAM/storage.
     */
    static Swap swapOf(Product from, Product to, int quantity, Set<ProductType> keyParts, BigDecimal upgradeCap) {
        int priceOrder = to.getPrice().compareTo(from.getPrice());
        if (priceOrder == 0) {
            return null;   // neither cheaper nor an upgrade
        }
        if (priceOrder > 0) {
            if (!UPGRADABLE.contains(from.getProductType())) {
                return null;
            }
            Swap upgrade = new Swap(from, to, quantity, Kind.WORTH_UPGRADE);
            boolean worthIt = upgrade.scoreChange() >= UPGRADE_MIN_POINTS
                    && upgrade.saving().negate().compareTo(upgradeCap) <= 0;
            return worthIt ? upgrade : null;
        }
        Swap same = new Swap(from, to, quantity, Kind.SAME_PERFORMANCE);
        if (same.scoreChange() >= 0) {
            return same;
        }
        Swap cut = new Swap(from, to, quantity, Kind.SMALL_CUT);
        boolean small = -cut.scoreChange() <= MAX_SCORE_LOSS && cut.saving().compareTo(MIN_SMALL_CUT_SAVING) >= 0;
        return small && !keyParts.contains(from.getProductType()) ? cut : null;
    }

    /** Applies the swaps best first; one that clashes with the swaps already applied is left out. */
    private OptimizedBuild combine(List<Swap> suggestions, Map<Long, Integer> build, Map<Long, Product> known,
                                   CompatibilityReport current) {
        Map<Long, Integer> optimized = build;
        Set<Long> changedLines = new HashSet<>();
        for (Swap swap : suggestions) {
            if (changedLines.contains(swap.from().getId())) {
                continue;   // a line is swapped once; the other suggestion for it was the second best
            }
            Map<Long, Integer> tried = withSwap(optimized, swap.from().getId(), swap.to().getId());
            // two lines (e.g. two RAM kits) can get the same replacement: the merged quantity must be in stock too
            boolean inStock = tried.get(swap.to().getId()) <= swap.to().getStockQuantity();
            if (inStock && keepsWorking(tried, known, current)) {
                optimized = tried;
                changedLines.add(swap.from().getId());
            }
        }
        if (changedLines.isEmpty()) {
            return null;
        }
        CompatibilityReport report = compatibilityService.checkLoaded(products(optimized, known), optimized);
        List<Line> lines = optimized.entrySet().stream().map(e -> {
            Product p = known.get(e.getKey());
            return new Line(p.getId(), p.getName(), p.getProductType(), e.getValue(), p.getPrice());
        }).toList();
        return new OptimizedBuild(lines, current.totalPrice().subtract(report.totalPrice()), report);
    }

    private boolean keepsWorking(Map<Long, Integer> quantities, Map<Long, Product> known, CompatibilityReport current) {
        return compatibilityService.checkLoaded(products(quantities, known), quantities).keepsWorkingComparedTo(current);
    }

    /**
     * A copy of the build with one product replaced, in the same place (merged if the new one is already there).
     * Also used by TradeOffService.
     */
    static Map<Long, Integer> withSwap(Map<Long, Integer> build, Long fromId, Long toId) {
        Map<Long, Integer> copy = new LinkedHashMap<>();
        build.forEach((id, quantity) -> copy.merge(id.equals(fromId) ? toId : id, quantity, Integer::sum));
        return copy;
    }

    private static List<Product> products(Map<Long, Integer> quantities, Map<Long, Product> known) {
        return quantities.keySet().stream().map(known::get).toList();
    }

    private static Map<Long, Product> byId(List<Product> products) {
        return products.stream().collect(Collectors.toMap(Product::getId, Function.identity()));
    }

    private static Suggestion toSuggestion(Swap swap) {
        return new Suggestion(swap.kind(), PartInfo.from(swap.from()), PartInfo.from(swap.to()), swap.quantity(),
                swap.saving(), swap.scoreChange(), reason(swap));
    }

    /** The sentence the customer sees. Also used by TradeOffService when the AI gave no reason. */
    static String reason(Swap swap) {
        String saving = "$" + swap.saving().setScale(2, RoundingMode.HALF_UP).toPlainString();
        return switch (swap.kind()) {
            case WORTH_UPGRADE -> points(swap.scoreChange()) + " more for only $"
                    + swap.saving().negate().setScale(2, RoundingMode.HALF_UP).toPlainString() + " more.";
            case SMALL_CUT -> "Only " + points(-swap.scoreChange()) + " less, for " + saving + " less.";
            case SAME_PERFORMANCE -> swap.scoreChange() > 0
                    ? points(swap.scoreChange()) + " more, and " + saving + " cheaper."
                    : "The same performance score for " + saving + " less.";
        };
    }

    private static String points(int n) {
        return n + (n == 1 ? " performance point" : " performance points");
    }
}

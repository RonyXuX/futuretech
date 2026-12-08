package com.futuretech.service;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.forge.ai.UseCase;

/**
 * ForgeAI's plain-Java builder: picks a whole PC for a budget and use case without AI. Used when Gemini
 * can't answer (busy, timeout, no key, only broken builds) or is switched off (FORGE_AI_MODE=rules),
 * so a recommendation never ends in an error.
 *
 * For every CPU in stock:
 * 1. Start cheap: the cheapest board, RAM (enough GB for the use), SSD and, if the use needs one, GPU
 *    that fit that CPU.
 * 2. Upgrade step by step: of the GPU, RAM and storage upgrades that still fit the budget, take the one
 *    with the most weighted performance points per extra dollar; repeat until nothing fits.
 *    The weights say what matters for the use (e.g. gaming: GPU x3, CPU x2).
 * Case, cooler and PSU are fitted around those parts each time: the cheapest that work with them.
 * The CPU whose build has the highest weighted score wins (office: the cheapest build).
 *
 * Every step is checked by the rule engine (CompatibilityService), and a build may have no warnings.
 */
@Service
public class RuleBasedBuilder {

    /** The parts that make a PC faster; only these are upgraded (same idea as BudgetOptimizerService.UPGRADABLE). */
    private static final List<ProductType> UPGRADED = List.of(ProductType.GPU, ProductType.RAM, ProductType.STORAGE);
    /** The parts named in the summary, in this order when two have the same weight. */
    private static final List<ProductType> PERFORMANCE_PARTS = List.of(ProductType.CPU, ProductType.GPU, ProductType.RAM,
            ProductType.STORAGE);

    /** A complete, compatible build without warnings; parts = product id -> quantity. */
    public record Result(Map<Long, Integer> parts, CompatibilityReport report) {
        public BigDecimal price() {
            return report.totalPrice();
        }
    }

    /** The in-stock catalog, sorted cheapest first per type, plus the lowest possible price of case + cooler + PSU. */
    private record Shop(Map<ProductType, List<Product>> byType, Map<Long, Product> byId, BigDecimal cheapestSupport) {
        List<Product> of(ProductType type) {
            return byType.getOrDefault(type, List.of());
        }
    }

    private final CompatibilityService compatibilityService;
    private final BuildPartsLoader buildPartsLoader;

    public RuleBasedBuilder(CompatibilityService compatibilityService, BuildPartsLoader buildPartsLoader) {
        this.compatibilityService = compatibilityService;
        this.buildPartsLoader = buildPartsLoader;
    }

    /**
     * The best build within the budget; if none fits, the cheapest working build (the caller says how much
     * more it costs). Empty only if the catalog can't make any complete PC.
     *
     * @param catalog the active, in-stock PC parts (CatalogPrompt)
     */
    @Transactional(readOnly = true)
    public Optional<Result> build(Collection<Product> catalog, BigDecimal budget, UseCase useCase) {
        Shop shop = shop(catalog);
        buildPartsLoader.preload(shop.byId().values());

        Result best = null;
        Result cheapest = null;
        for (Product cpu : shop.of(ProductType.CPU)) {
            // CPUs come cheapest first: once one is over budget even with the cheapest parts, only the closest build matters
            if (cheapest != null && cpu.getPrice().add(shop.cheapestSupport()).compareTo(budget) > 0) {
                break;
            }
            Map<Long, Integer> core = startCore(cpu, useCase, shop);
            if (core == null) {
                continue;
            }
            Result result = useCase == UseCase.OFFICE ? complete(core, shop) : upgraded(core, budget, useCase, shop);
            if (result == null) {
                continue;
            }
            if (cheapest == null || result.price().compareTo(cheapest.price()) < 0) {
                cheapest = result;
            }
            if (result.price().compareTo(budget) <= 0 && (best == null || isBetter(result, best, useCase, shop))) {
                best = result;
            }
        }
        return Optional.ofNullable(best != null ? best : cheapest);
    }

    /** What each part is worth for the use; 0 = not upgraded (and a GPU only if the CPU needs one). */
    static int weight(UseCase useCase, ProductType type) {
        Map<ProductType, Integer> weights = switch (useCase) {
            case GAMING -> Map.of(ProductType.GPU, 3, ProductType.CPU, 2, ProductType.RAM, 1, ProductType.STORAGE, 1);
            case EDITING -> Map.of(ProductType.CPU, 3, ProductType.RAM, 2, ProductType.GPU, 2, ProductType.STORAGE, 1);
            case STREAMING -> Map.of(ProductType.CPU, 3, ProductType.GPU, 3, ProductType.RAM, 1, ProductType.STORAGE, 1);
            case PROGRAMMING -> Map.of(ProductType.CPU, 3, ProductType.RAM, 2, ProductType.STORAGE, 1);
            case GENERAL -> Map.of(ProductType.CPU, 2, ProductType.GPU, 2, ProductType.RAM, 1, ProductType.STORAGE, 1);
            case OFFICE -> Map.of();
        };
        return weights.getOrDefault(type, 0);
    }

    /** Same numbers as the use case guidance the AI gets (UseCase). */
    static int minRamGb(UseCase useCase) {
        return switch (useCase) {
            case EDITING, STREAMING, PROGRAMMING -> 32;
            default -> 16;
        };
    }

    /** The build's name for the customer. */
    static String name(UseCase useCase) {
        return switch (useCase) {
            case GAMING -> "Gaming";
            case EDITING -> "Creator";
            case STREAMING -> "Streaming";
            case PROGRAMMING -> "Developer";
            case OFFICE -> "Office";
            case GENERAL -> "Everyday";
        } + " build by the ForgeAI rule engine";
    }

    /** One sentence on how it was chosen. */
    static String summary(UseCase useCase) {
        if (useCase == UseCase.OFFICE) {
            return "The most affordable complete PC for office and study: enough memory, a fast SSD and no graphics "
                    + "card it doesn't need. Every part passed our compatibility rules.";
        }
        String focus = PERFORMANCE_PARTS.stream()
                .filter(type -> weight(useCase, type) > 0)
                .sorted(Comparator.comparing((ProductType type) -> weight(useCase, type)).reversed())
                .limit(2)
                .map(RuleBasedBuilder::label)
                .collect(Collectors.joining(" and "));
        return "Spends your budget where it matters most for this use, the " + focus
                + " first, then the rest. Every part passed our compatibility rules.";
    }

    private static String label(ProductType type) {
        return switch (type) {
            case CPU -> "processor";
            case GPU -> "graphics card";
            case RAM -> "memory";
            default -> "storage";
        };
    }

    private Shop shop(Collection<Product> catalog) {
        Map<ProductType, List<Product>> byType = catalog.stream()
                .filter(p -> p.getStockQuantity() > 0 && p.getPerformanceScore() != null)
                .sorted(Comparator.comparing(Product::getPrice)
                        .thenComparing(Product::getPerformanceScore, Comparator.reverseOrder()))
                .collect(Collectors.groupingBy(Product::getProductType, LinkedHashMap::new, Collectors.toList()));
        Map<Long, Product> byId = byType.values().stream().flatMap(List::stream)
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        BigDecimal cheapestSupport = List.of(ProductType.CASE, ProductType.COOLER, ProductType.PSU).stream()
                .map(type -> byType.getOrDefault(type, List.of()).stream().findFirst().map(Product::getPrice)
                        .orElse(BigDecimal.ZERO))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new Shop(byType, byId, cheapestSupport);
    }

    /** CPU + the cheapest board, RAM, drive (and GPU when wanted or needed) that fit it; null if none fit. */
    private Map<Long, Integer> startCore(Product cpu, UseCase useCase, Shop shop) {
        Map<Long, Integer> parts = new LinkedHashMap<>();
        parts.put(cpu.getId(), 1);
        parts = cheapestFitting(parts, ProductType.MOTHERBOARD, p -> true, shop);
        if (parts == null) {
            return null;
        }
        Map<Long, Integer> withRam = cheapestFitting(parts, ProductType.RAM,
                p -> capacity(p) >= minRamGb(useCase), shop);
        parts = withRam != null ? withRam : cheapestFitting(parts, ProductType.RAM, p -> true, shop);
        if (parts == null) {
            return null;
        }
        // an SSD as the system drive; a hard disk only if no SSD fits
        Map<Long, Integer> withSsd = cheapestFitting(parts, ProductType.STORAGE, buildPartsLoader::isSsd, shop);
        parts = withSsd != null ? withSsd : cheapestFitting(parts, ProductType.STORAGE, p -> true, shop);
        if (parts == null) {
            return null;
        }
        boolean needsGpu = check(parts, shop).missingParts().contains(ProductType.GPU);   // no integrated graphics
        if (needsGpu || weight(useCase, ProductType.GPU) > 0) {
            Map<Long, Integer> withGpu = cheapestFitting(parts, ProductType.GPU, p -> true, shop);
            if (withGpu != null) {
                parts = withGpu;
            } else if (needsGpu) {
                return null;
            }
        }
        return parts;
    }

    /** Upgrades the core one step at a time while the whole build still fits the budget. */
    private Result upgraded(Map<Long, Integer> core, BigDecimal budget, UseCase useCase, Shop shop) {
        Result best = complete(core, shop);
        if (best == null || best.price().compareTo(budget) > 0) {
            return best;
        }
        while (true) {
            Map<Long, Integer> current = core;
            BigDecimal corePrice = price(current, shop);
            // every upgrade raises the weighted score, so this loop ends
            List<Upgrade> upgrades = current.keySet().stream()
                    .map(shop.byId()::get)
                    .filter(from -> UPGRADED.contains(from.getProductType()) && weight(useCase, from.getProductType()) > 0)
                    .flatMap(from -> shop.of(from.getProductType()).stream()
                            .filter(to -> !current.containsKey(to.getId()))
                            .filter(to -> to.getPrice().compareTo(from.getPrice()) > 0
                                    && to.getPerformanceScore() > from.getPerformanceScore())
                            .filter(to -> to.getStockQuantity() >= current.get(from.getId()))
                            .filter(to -> capacity(to) >= capacity(from))
                            .map(to -> new Upgrade(from, to, weight(useCase, from.getProductType()))))
                    .sorted(Comparator.comparing(Upgrade::pointsPerDollar).reversed())
                    .toList();
            Result next = null;
            for (Upgrade upgrade : upgrades) {
                BigDecimal lowestTotal = corePrice.add(upgrade.extraCost()).add(shop.cheapestSupport());
                if (lowestTotal.compareTo(budget) > 0) {
                    continue;   // can't fit even with the cheapest case, cooler and PSU: skip the rule checks
                }
                Map<Long, Integer> tried = BudgetOptimizerService.withSwap(current, upgrade.from().getId(),
                        upgrade.to().getId());
                Result result = complete(tried, shop);
                if (result != null && result.price().compareTo(budget) <= 0) {
                    core = tried;
                    next = result;
                    break;
                }
            }
            if (next == null) {
                return best;
            }
            best = next;
        }
    }

    private record Upgrade(Product from, Product to, int weight) {
        BigDecimal extraCost() {
            return to.getPrice().subtract(from.getPrice());
        }

        double pointsPerDollar() {
            return weight * (to.getPerformanceScore() - from.getPerformanceScore()) / extraCost().doubleValue();
        }
    }

    /**
     * Adds the cheapest case, cooler and PSU that work with the core. Tries the cases cheapest first,
     * because the cheapest case may leave no room for any cooler or PSU. null if nothing fits.
     */
    private Result complete(Map<Long, Integer> core, Shop shop) {
        for (Product pcCase : shop.of(ProductType.CASE)) {
            Map<Long, Integer> parts = with(core, pcCase);
            if (!fits(check(parts, shop))) {
                continue;
            }
            parts = cheapestFitting(parts, ProductType.COOLER, p -> true, shop);
            if (parts == null) {
                continue;
            }
            parts = cheapestFitting(parts, ProductType.PSU, p -> true, shop);
            if (parts == null) {
                continue;
            }
            CompatibilityReport report = check(parts, shop);
            if (report.complete() && fits(report)) {
                return new Result(parts, report);
            }
        }
        return null;
    }

    /** The parts plus the cheapest product of the type that passes the filter and the rules; null if none. */
    private Map<Long, Integer> cheapestFitting(Map<Long, Integer> parts, ProductType type, Predicate<Product> filter,
                                               Shop shop) {
        for (Product candidate : shop.of(type)) {
            if (filter.test(candidate)) {
                Map<Long, Integer> tried = with(parts, candidate);
                if (fits(check(tried, shop))) {
                    return tried;
                }
            }
        }
        return null;
    }

    /** No errors and no warnings: a recommended build shouldn't start with a PSU that is cutting it close. */
    private static boolean fits(CompatibilityReport report) {
        return report.compatible() && report.warnings().isEmpty();
    }

    private CompatibilityReport check(Map<Long, Integer> parts, Shop shop) {
        return compatibilityService.checkLoaded(parts.keySet().stream().map(shop.byId()::get).toList(), parts);
    }

    private boolean isBetter(Result a, Result b, UseCase useCase, Shop shop) {
        if (useCase == UseCase.OFFICE) {
            return a.price().compareTo(b.price()) < 0;
        }
        int scoreA = weightedScore(a, useCase, shop);
        int scoreB = weightedScore(b, useCase, shop);
        return scoreA != scoreB ? scoreA > scoreB : a.price().compareTo(b.price()) < 0;
    }

    private static int weightedScore(Result result, UseCase useCase, Shop shop) {
        return result.parts().keySet().stream().map(shop.byId()::get)
                .mapToInt(p -> weight(useCase, p.getProductType()) * p.getPerformanceScore())
                .sum();
    }

    private int capacity(Product p) {
        Integer gb = buildPartsLoader.capacityGb(p);
        return gb == null ? 0 : gb;
    }

    private static Map<Long, Integer> with(Map<Long, Integer> parts, Product product) {
        Map<Long, Integer> copy = new LinkedHashMap<>(parts);
        copy.put(product.getId(), 1);
        return copy;
    }

    private static BigDecimal price(Map<Long, Integer> parts, Shop shop) {
        return parts.entrySet().stream()
                .map(e -> shop.byId().get(e.getKey()).getPrice().multiply(BigDecimal.valueOf(e.getValue())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}

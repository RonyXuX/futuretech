package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.futuretech.dto.forge.BuildCheckRequest.Item;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.OptimizeRequest;
import com.futuretech.dto.forge.OptimizeResponse;
import com.futuretech.dto.forge.OptimizeResponse.Kind;
import com.futuretech.dto.forge.OptimizeResponse.Suggestion;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.UnprocessableException;
import com.futuretech.forge.Issue;
import com.futuretech.forge.ai.UseCase;
import com.futuretech.repository.ProductRepository;

/**
 * The rule engine is replaced by a small fake with known clashes, so every optimizer path
 * (same performance, small cut, too big a loss, too small a saving, key part, clash, new warning,
 * new missing part, out of stock, combined build) is tested with plain objects.
 */
@ExtendWith(MockitoExtension.class)
class BudgetOptimizerServiceTest {

    @Mock private CompatibilityService compatibilityService;
    @Mock private ProductRepository productRepository;
    @Mock private BuildPartsLoader buildPartsLoader;

    private BudgetOptimizerService optimizer;
    private final Map<Long, Product> catalog = new LinkedHashMap<>();

    /** CPU, board, RAM, SSD, PSU, case, cooler, GPU: $1390. */
    private static final long[] BUILD = {1, 2, 3, 4, 5, 6, 7, 8};

    @BeforeEach
    void setUp() {
        // the build
        add(1, ProductType.CPU, "300.00", 70, 5);
        add(2, ProductType.MOTHERBOARD, "200.00", 60, 5);
        add(3, ProductType.RAM, "100.00", 60, 5);
        add(4, ProductType.STORAGE, "80.00", 50, 5);
        add(5, ProductType.PSU, "90.00", 50, 5);
        add(6, ProductType.CASE, "80.00", 50, 5);
        add(7, ProductType.COOLER, "40.00", 50, 5);
        add(8, ProductType.GPU, "500.00", 80, 5);
        // possible replacements
        add(11, ProductType.CPU, "250.00", 70, 5);          // same score, $50 less: SAME_PERFORMANCE
        add(12, ProductType.CPU, "150.00", 40, 5);          // 30 points less: too big a loss
        add(13, ProductType.GPU, "400.00", 75, 5);          // 5 points less, $100 less: SMALL_CUT
        add(14, ProductType.GPU, "480.00", 72, 5);          // only $20 less: too small a saving
        add(15, ProductType.MOTHERBOARD, "120.00", 60, 5);  // the fake rule engine says it doesn't fit
        add(16, ProductType.PSU, "60.00", 50, 5);           // causes a wattage warning
        add(19, ProductType.MOTHERBOARD, "150.00", 60, 5);  // fine alone, clashes with CPU 11
        add(20, ProductType.RAM, "60.00", 60, 0);           // out of stock
        add(30, ProductType.CASE, "200.00", 90, 5);         // pricier and better, but a case is never an upgrade
        add(40, ProductType.GPU, "580.00", 90, 5);          // UPGRADE: +10 points for $80 (cap: 10% of $1390)

        optimizer = new BudgetOptimizerService(compatibilityService, productRepository, buildPartsLoader);
        lenient().when(compatibilityService.check(any())).thenAnswer(call -> {
            List<Item> items = call.getArgument(0);
            Map<Long, Integer> quantities = CompatibilityService.mergeQuantities(items);
            return fakeRuleEngine(quantities);
        });
        lenient().when(compatibilityService.checkLoaded(anyList(), anyMap()))
                .thenAnswer(call -> fakeRuleEngine(call.getArgument(1)));
        lenient().when(productRepository.findAllById(any())).thenAnswer(call -> {
            Collection<Long> ids = call.getArgument(0);
            return ids.stream().map(catalog::get).toList();
        });
        lenient().when(productRepository.findByProductTypeAndActiveTrue(any())).thenAnswer(call ->
                catalog.values().stream().filter(p -> p.getProductType() == call.getArgument(0)).toList());
    }

    @Test
    void findsSamePerformanceAndSmallCutSwaps_bestFirst() {
        OptimizeResponse result = optimizer.optimize(request(null, BUILD));

        assertThat(result.currentTotal()).isEqualByComparingTo("1390.00");
        // savings first, then upgrades: GPU 40 is +10 points for $80 (cap: 10% of $1390 = $139)
        assertThat(result.suggestions()).extracting(s -> s.replace().productId() + "->" + s.with().productId())
                .containsExactly("1->11", "2->19", "8->13", "8->40");
        Suggestion cpu = result.suggestions().get(0);
        assertThat(cpu.kind()).isEqualTo(Kind.SAME_PERFORMANCE);
        assertThat(cpu.saving()).isEqualByComparingTo("50.00");
        assertThat(cpu.scoreChange()).isZero();
        assertThat(cpu.reason()).isEqualTo("The same performance score for $50.00 less.");
        Suggestion gpu = result.suggestions().get(2);
        assertThat(gpu.kind()).isEqualTo(Kind.SMALL_CUT);
        assertThat(gpu.scoreChange()).isEqualTo(-5);
        assertThat(gpu.reason()).isEqualTo("Only 5 performance points less, for $100.00 less.");
    }

    @Test
    void neverSuggests_bigLosses_smallSavings_clashes_newWarnings_orOutOfStock() {
        OptimizeResponse result = optimizer.optimize(request(null, BUILD));

        assertThat(result.suggestions()).extracting(s -> s.with().productId())
                .isNotEmpty().doesNotContain(12L, 14L, 15L, 16L, 20L);
    }

    // ---------- upgrades ----------

    @Test
    void worthUpgrade_isOffered_butNeverPutIntoTheOptimizedBuild() {
        OptimizeResponse result = optimizer.optimize(request(null, BUILD));

        assertThat(result.suggestions()).filteredOn(s -> s.kind() == Kind.WORTH_UPGRADE).singleElement()
                .satisfies(s -> {
                    assertThat(s.with().productId()).isEqualTo(40L);
                    assertThat(s.saving()).isEqualByComparingTo("-80.00");   // negative: it costs more
                    assertThat(s.scoreChange()).isEqualTo(10);
                    assertThat(s.reason()).isEqualTo("10 performance points more for only $80.00 more.");
                });
        assertThat(result.optimized().items()).extracting(OptimizeResponse.Line::productId).doesNotContain(40L);
    }

    @Test
    void anUpgradeOverTenPercentOfTheBudget_isNotOffered() {
        // budget $700: the cap is $70, and GPU 40 costs $80 more
        OptimizeResponse result = optimizer.optimize(new OptimizeRequest(
                Arrays.stream(BUILD).mapToObj(id -> new Item(id, 1)).toList(), null, new BigDecimal("700")));

        assertThat(result.suggestions()).noneMatch(s -> s.kind() == Kind.WORTH_UPGRADE);
    }

    @Test
    void anUpgradeGainingFewerThan8Points_isNotOffered() {
        add(31, ProductType.GPU, "540.00", 87, 5);   // only 7 points more

        OptimizeResponse result = optimizer.optimize(request(null, BUILD));

        assertThat(result.suggestions()).extracting(s -> s.with().productId()).doesNotContain(31L).contains(40L);
    }

    @Test
    void anUpgradeThatBreaksTheBuild_isNotOffered() {
        add(41, ProductType.GPU, "560.00", 95, 5);   // better and cheaper than 40, but too long (fake rule)

        OptimizeResponse result = optimizer.optimize(request(null, BUILD));

        assertThat(result.suggestions()).extracting(s -> s.with().productId()).contains(40L).doesNotContain(41L);
    }

    @Test
    void onlyCpuGpuRamAndStorage_areEverUpgraded() {
        add(32, ProductType.MOTHERBOARD, "250.00", 90, 5);   // +30 points for $50: would pass every limit
        add(33, ProductType.PSU, "120.00", 80, 5);           // +30 points for $30
        add(34, ProductType.COOLER, "60.00", 90, 5);         // +40 points for $20

        OptimizeResponse result = optimizer.optimize(request(null, BUILD));

        assertThat(result.suggestions()).filteredOn(s -> s.kind() == Kind.WORTH_UPGRADE)
                .extracting(s -> s.replace().productType())
                .isNotEmpty()
                .allMatch(type -> type == ProductType.CPU || type == ProductType.GPU
                        || type == ProductType.RAM || type == ProductType.STORAGE);
        assertThat(result.suggestions()).extracting(s -> s.with().productId()).doesNotContain(30L, 32L, 33L, 34L);
    }

    @Test
    void optimizedBuild_combinesTheSwaps_butLeavesOutOneThatClashes() {
        OptimizeResponse result = optimizer.optimize(request(null, BUILD));

        // CPU 11 goes in first; board 19 clashes with it, so the board stays; GPU 13 still fits
        assertThat(result.optimized().items()).extracting(OptimizeResponse.Line::productId)
                .containsExactly(11L, 2L, 3L, 4L, 5L, 6L, 7L, 13L);
        assertThat(result.optimized().saving()).isEqualByComparingTo("150.00");
        assertThat(result.optimized().report().compatible()).isTrue();
        assertThat(result.optimized().report().totalPrice()).isEqualByComparingTo("1240.00");
    }

    @Test
    void gaming_neverDowngradesTheGpu_butStillTakesACheaperEqualOne() {
        assertThat(optimizer.optimize(request(UseCase.GAMING, BUILD)).suggestions())
                .extracting(s -> s.with().productId()).doesNotContain(13L);

        add(21, ProductType.GPU, "450.00", 80, 5);   // same score, $50 less
        assertThat(optimizer.optimize(request(UseCase.GAMING, BUILD)).suggestions())
                .anySatisfy(s -> {
                    assertThat(s.with().productId()).isEqualTo(21L);
                    assertThat(s.kind()).isEqualTo(Kind.SAME_PERFORMANCE);
                });
    }

    @Test
    void aSwapThatLeavesAPartMissing_isNotSuggested() {
        add(22, ProductType.CPU, "200.00", 70, 5);   // no integrated graphics: needs a GPU

        OptimizeResponse withoutGpu = optimizer.optimize(request(UseCase.OFFICE, 1, 2, 3, 4, 5, 6, 7));

        assertThat(withoutGpu.suggestions()).extracting(s -> s.with().productId()).doesNotContain(22L).contains(11L);
    }

    @Test
    void severalOfAPart_savingCountsTheQuantity() {
        add(23, ProductType.RAM, "70.00", 60, 5);   // same score, $30 less each

        OptimizeResponse result = optimizer.optimize(new OptimizeRequest(List.of(
                new Item(1L, 1), new Item(2L, 1), new Item(3L, 2), new Item(4L, 1), new Item(5L, 1),
                new Item(6L, 1), new Item(7L, 1), new Item(8L, 1)), null));

        assertThat(result.suggestions()).filteredOn(s -> s.with().productId() == 23L).singleElement()
                .satisfies(s -> {
                    assertThat(s.quantity()).isEqualTo(2);
                    assertThat(s.saving()).isEqualByComparingTo("60.00");
                });
    }

    @Test
    void twoLinesWithTheSameCheaperReplacement_neverAskForMoreThanTheStock() {
        add(24, ProductType.RAM, "95.00", 60, 5);   // a second RAM kit in the build
        add(25, ProductType.RAM, "50.00", 60, 1);   // the best swap for BOTH kits, but only 1 in stock

        OptimizeResponse result = optimizer.optimize(request(null, 1, 2, 3, 24, 4, 5, 6, 7, 8));

        // each kit alone may take it...
        assertThat(result.suggestions()).filteredOn(s -> s.with().productId() == 25L).hasSize(2);
        // ...but the combined build only once
        assertThat(result.optimized().items()).filteredOn(l -> l.productId() == 25L).singleElement()
                .satisfies(l -> assertThat(l.quantity()).isEqualTo(1));
    }

    @Test
    void neverSuggests_aSmallerDriveOrRamKit_evenWithTheSameScore() {
        add(60, ProductType.STORAGE, "50.00", 50, 5);   // same score, $30 less, but 1 TB instead of 4 TB
        add(61, ProductType.STORAGE, "60.00", 50, 5);   // same score, $20 less, also 4 TB: fine
        add(62, ProductType.RAM, "70.00", 60, 5);       // same score, $30 less, but 16 GB instead of 32 GB
        Map<Long, Integer> capacityGb = Map.of(3L, 32, 4L, 4000, 60L, 1000, 61L, 4000, 62L, 16);
        when(buildPartsLoader.capacityGb(any())).thenAnswer(call -> capacityGb.get(call.<Product>getArgument(0).getId()));

        OptimizeResponse result = optimizer.optimize(request(null, BUILD));

        assertThat(result.suggestions()).extracting(s -> s.with().productId()).contains(61L).doesNotContain(60L, 62L);
    }

    @Test
    void aBrokenBuild_isRefusedWith422_listingTheErrors() {
        assertThatThrownBy(() -> optimizer.optimize(request(null, 1, 15, 3, 4, 5, 6, 7, 8)))
                .isInstanceOfSatisfying(UnprocessableException.class, e -> {
                    assertThat(e.getMessage()).contains("Fix the compatibility errors first");
                    assertThat(e.getProblems()).containsExactly("Board 15 doesn't fit CPU.");
                });
    }

    @Test
    void nothingToSave_givesNoSuggestionsAndNoOptimizedBuild() {
        OptimizeResponse result = optimizer.optimize(request(null, 30));   // only the case, nothing cheaper

        assertThat(result.suggestions()).isEmpty();
        assertThat(result.optimized()).isNull();
    }

    @Test
    void emptyBuild_isFine() {
        OptimizeResponse result = optimizer.optimize(request(null));

        assertThat(result.suggestions()).isEmpty();
        assertThat(result.optimized()).isNull();
        assertThat(result.currentTotal()).isEqualByComparingTo("0");
    }

    // ---------- helpers ----------

    /** Fake rules: board 15 never fits; CPU 11 + board 19 clash; PSU 16 gives a warning; CPU 22 needs a GPU. */
    private CompatibilityReport fakeRuleEngine(Map<Long, Integer> quantities) {
        Set<Long> ids = quantities.keySet();
        List<Issue> errors = new ArrayList<>();
        if (ids.contains(15L)) {
            errors.add(Issue.error("SOCKET", "Board 15 doesn't fit CPU.", 15L));
        }
        if (ids.contains(41L)) {
            errors.add(Issue.error("GPU_LENGTH", "GPU 41 is too long for the case.", 41L));
        }
        if (ids.contains(11L) && ids.contains(19L)) {
            errors.add(Issue.error("SOCKET", "CPU 11 doesn't fit board 19.", 11L, 19L));
        }
        List<Issue> warnings = ids.contains(16L)
                ? List.of(Issue.warning("PSU_WATTAGE", "Little headroom.", 16L))
                : List.of();
        boolean hasGpu = ids.stream().anyMatch(id -> catalog.get(id).getProductType() == ProductType.GPU);
        List<ProductType> missing = ids.contains(22L) && !hasGpu ? List.of(ProductType.GPU) : List.of();
        BigDecimal total = quantities.entrySet().stream()
                .map(e -> catalog.get(e.getKey()).getPrice().multiply(BigDecimal.valueOf(e.getValue())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new CompatibilityReport(errors.isEmpty(), missing.isEmpty(), errors, warnings, missing, 400, total);
    }

    private static OptimizeRequest request(UseCase useCase, long... ids) {
        return new OptimizeRequest(Arrays.stream(ids).mapToObj(id -> new Item(id, 1)).toList(), useCase);
    }

    private void add(long id, ProductType type, String price, int score, int stock) {
        Product p = new Product();
        p.setId(id);
        p.setSku("FT-TEST-" + id);
        p.setName(type + " " + id);
        p.setProductType(type);
        p.setPrice(new BigDecimal(price));
        p.setPerformanceScore(score);
        p.setStockQuantity(stock);
        p.setActive(true);
        catalog.put(id, p);
    }
}

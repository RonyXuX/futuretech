package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.lenient;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.forge.Issue;
import com.futuretech.forge.ai.UseCase;
import com.futuretech.service.RuleBasedBuilder.Result;

/**
 * A small catalog and a fake rule engine with known clashes, so every expected build can be worked out
 * by hand (the sums are in the comments). The real rules have their own tests.
 */
@ExtendWith(MockitoExtension.class)
class RuleBasedBuilderTest {

    @Mock private CompatibilityService compatibilityService;
    @Mock private BuildPartsLoader buildPartsLoader;

    private RuleBasedBuilder builder;
    private final Map<Long, Product> catalog = new LinkedHashMap<>();
    private final Map<Long, Integer> capacityGb = Map.of(20L, 16, 21L, 32, 22L, 64, 30L, 2000, 31L, 1000, 32L, 2000);
    /** CPU 3 has no integrated graphics: the fake rule engine then needs a GPU. */
    private static final long CPU_WITHOUT_GRAPHICS = 3;

    @BeforeEach
    void setUp() {
        add(1, ProductType.CPU, "200", 50, 5);           // AM5
        add(2, ProductType.CPU, "400", 90, 5);           // AM5
        add(3, ProductType.CPU, "150", 60, 5);           // LGA, no integrated graphics
        add(10, ProductType.MOTHERBOARD, "100", 50, 5);  // AM5
        add(11, ProductType.MOTHERBOARD, "90", 50, 5);   // LGA
        add(20, ProductType.RAM, "50", 40, 5);           // 16 GB
        add(21, ProductType.RAM, "90", 50, 5);           // 32 GB
        add(22, ProductType.RAM, "200", 70, 5);          // 64 GB
        add(30, ProductType.STORAGE, "40", 10, 5);       // hard disk: cheapest, never the system drive
        add(31, ProductType.STORAGE, "70", 35, 5);       // 1 TB SSD
        add(32, ProductType.STORAGE, "150", 60, 5);      // 2 TB SSD
        add(40, ProductType.GPU, "300", 50, 5);
        add(41, ProductType.GPU, "700", 80, 5);          // with PSU 70: a wattage warning
        add(42, ProductType.GPU, "1500", 95, 5);         // too long for every case
        add(43, ProductType.GPU, "350", 99, 0);          // out of stock: never chosen
        add(50, ProductType.CASE, "60", 50, 5);
        add(60, ProductType.COOLER, "30", 50, 5);
        add(70, ProductType.PSU, "60", 50, 5);           // 550 W
        add(71, ProductType.PSU, "100", 60, 5);          // 850 W

        builder = new RuleBasedBuilder(compatibilityService, buildPartsLoader);
        lenient().when(compatibilityService.checkLoaded(anyList(), anyMap()))
                .thenAnswer(call -> fakeRuleEngine(call.getArgument(1)));
        lenient().when(buildPartsLoader.capacityGb(any()))
                .thenAnswer(call -> capacityGb.get(((Product) call.getArgument(0)).getId()));
        lenient().when(buildPartsLoader.isSsd(any()))
                .thenAnswer(call -> Set.of(31L, 32L).contains(((Product) call.getArgument(0)).getId()));
    }

    @Test
    void gaming_spendsTheBudgetOnTheGpuFirst_andFitsAStrongerPsuForIt() {
        // CPU 3 start: 150 + board 90 + RAM 50 + SSD 70 + GPU 300 + case 60 + cooler 30 + PSU 60 = $810.
        // Upgrades, best points per dollar first: SSD 32 (+$80), RAM 21 (+$40), GPU 41 (+$400, needs PSU 71: +$40),
        // RAM 22 (+$110) = $1480. Weighted: GPU 80x3 + CPU 60x2 + RAM 70 + SSD 60 = 490, more than CPU 1 or 2 reach.
        Result result = build("1500", UseCase.GAMING);

        assertThat(result.parts()).containsOnlyKeys(3L, 11L, 22L, 32L, 41L, 50L, 60L, 71L);
        assertThat(result.price()).isEqualByComparingTo("1480");
        assertThat(result.report().warnings()).isEmpty();
    }

    @Test
    void neverChoosesAPartThatDoesntFitOrIsOutOfStock() {
        Result result = build("10000", UseCase.GAMING);

        assertThat(result.parts()).doesNotContainKeys(42L, 43L);   // too long / out of stock
        assertThat(result.report().compatible()).isTrue();
        assertThat(result.report().complete()).isTrue();
    }

    @Test
    void office_isTheCheapestCompletePc_withAnSsd_andNoGraphicsCard() {
        // CPU 1 has integrated graphics: 200 + 100 + 50 + SSD 70 + 60 + 30 + 60 = $570
        Result result = build("2000", UseCase.OFFICE);

        assertThat(result.parts()).containsOnlyKeys(1L, 10L, 20L, 31L, 50L, 60L, 70L);
        assertThat(result.price()).isEqualByComparingTo("570");
    }

    @Test
    void editing_startsWith32GbOfRam() {
        // CPU 3 + board 90 + 32 GB 90 + SSD 70 + GPU 300 + 150 = $850, exactly the budget
        Result result = build("850", UseCase.EDITING);

        assertThat(result.parts()).containsOnlyKeys(3L, 11L, 21L, 31L, 40L, 50L, 60L, 70L);
    }

    @Test
    void programming_getsNoGraphicsCard_whenTheCpuHasIntegratedGraphics() {
        // CPU 2 (score 90) + board + 64 GB + 2 TB SSD + case, cooler, PSU = $1000; CPU 3 would need a GPU
        Result result = build("2000", UseCase.PROGRAMMING);

        assertThat(result.parts()).containsOnlyKeys(2L, 10L, 22L, 32L, 50L, 60L, 70L);
    }

    @Test
    void tooSmallABudget_givesTheCheapestWorkingPc_soTheCustomerSeesWhatItCosts() {
        Result result = build("300", UseCase.GAMING);

        assertThat(result.price()).isEqualByComparingTo("810");
        assertThat(result.parts()).containsOnlyKeys(3L, 11L, 20L, 31L, 40L, 50L, 60L, 70L);
    }

    @Test
    void noCaseInStock_noBuildAtAll() {
        catalog.remove(50L);

        assertThat(builder.build(catalog.values(), new BigDecimal("2000"), UseCase.GAMING)).isEmpty();
    }

    @Test
    void summary_namesTheMostImportantParts() {
        assertThat(RuleBasedBuilder.summary(UseCase.GAMING)).contains("the graphics card and processor first");
        assertThat(RuleBasedBuilder.summary(UseCase.STREAMING)).contains("the processor and graphics card first");
        assertThat(RuleBasedBuilder.summary(UseCase.OFFICE)).contains("most affordable");
        assertThat(RuleBasedBuilder.name(UseCase.EDITING)).isEqualTo("Creator build by the ForgeAI rule engine");
    }

    // ---------- helpers ----------

    private Result build(String budget, UseCase useCase) {
        return builder.build(catalog.values(), new BigDecimal(budget), useCase).orElseThrow();
    }

    /**
     * Socket: CPUs 1 and 2 need board 10, CPU 3 needs board 11. GPU 42 fits no case.
     * GPU 41 with PSU 70: wattage warning. CPU 3 without a GPU: GPU missing.
     */
    private CompatibilityReport fakeRuleEngine(Map<Long, Integer> parts) {
        Set<Long> ids = parts.keySet();
        List<Issue> errors = new ArrayList<>();
        List<Issue> warnings = new ArrayList<>();
        if ((ids.contains(1L) || ids.contains(2L)) && ids.contains(11L)
                || ids.contains(CPU_WITHOUT_GRAPHICS) && ids.contains(10L)) {
            errors.add(Issue.error("SOCKET", "Wrong socket."));
        }
        if (ids.contains(42L) && ids.contains(50L)) {
            errors.add(Issue.error("GPU_LENGTH", "Too long."));
        }
        if (ids.contains(41L) && ids.contains(70L)) {
            warnings.add(Issue.warning("PSU_WATTAGE", "Little headroom."));
        }
        List<ProductType> types = ids.stream().map(id -> catalog.get(id).getProductType()).toList();
        List<ProductType> missing = new ArrayList<>(List.of(ProductType.CPU, ProductType.MOTHERBOARD, ProductType.RAM,
                ProductType.STORAGE, ProductType.PSU, ProductType.CASE, ProductType.COOLER));
        missing.removeAll(types);
        if (ids.contains(CPU_WITHOUT_GRAPHICS) && !types.contains(ProductType.GPU)) {
            missing.add(ProductType.GPU);
        }
        BigDecimal total = parts.entrySet().stream()
                .map(e -> catalog.get(e.getKey()).getPrice().multiply(BigDecimal.valueOf(e.getValue())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new CompatibilityReport(errors.isEmpty(), missing.isEmpty(), errors, warnings, missing, 400, total);
    }

    private void add(long id, ProductType type, String price, int score, int stock) {
        Product p = new Product();
        p.setId(id);
        p.setName(type + " " + id);
        p.setProductType(type);
        p.setPrice(new BigDecimal(price));
        p.setPerformanceScore(score);
        p.setStockQuantity(stock);
        p.setActive(true);
        catalog.put(id, p);
    }
}

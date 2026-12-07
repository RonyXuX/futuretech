package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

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
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.ForgeAiException;
import com.futuretech.exception.UnprocessableException;
import com.futuretech.forge.Issue;
import com.futuretech.forge.ai.AiTradeOffs;
import com.futuretech.forge.ai.AiTradeOffs.AiTradeOff;
import com.futuretech.forge.ai.BuildAdvisor;
import com.futuretech.forge.ai.UseCase;
import com.futuretech.repository.ProductRepository;
import com.futuretech.service.CatalogPrompt.Catalog;

/**
 * The AI is a mock that returns prepared trade-offs; the rule engine is a small fake. Every check a
 * swap must pass is tested on its own, plus the fallback to the plain-Java optimizer.
 */
@ExtendWith(MockitoExtension.class)
class TradeOffServiceTest {

    private static final BigDecimal BUDGET = new BigDecimal("1500");   // upgrade cap: $150

    @Mock private BuildAdvisor advisor;
    @Mock private CompatibilityService compatibilityService;
    @Mock private BudgetOptimizerService optimizer;
    @Mock private ProductRepository productRepository;
    @Mock private CatalogPrompt catalogPrompt;
    @Mock private RecommendationLimiter limiter;

    private TradeOffService service;
    private final Map<Long, Product> products = new LinkedHashMap<>();
    private Catalog catalog;

    /** CPU, board, RAM, SSD, PSU, case, cooler, GPU: $1390. */
    private static final long[] BUILD = {1, 2, 3, 4, 5, 6, 7, 8};

    @BeforeEach
    void setUp() {
        add(1, ProductType.CPU, "300.00", 70, 5);
        add(2, ProductType.MOTHERBOARD, "200.00", 60, 5);
        add(3, ProductType.RAM, "100.00", 60, 5);
        add(4, ProductType.STORAGE, "80.00", 50, 5);
        add(5, ProductType.PSU, "90.00", 50, 5);
        add(6, ProductType.CASE, "80.00", 50, 5);
        add(7, ProductType.COOLER, "40.00", 50, 5);
        add(8, ProductType.GPU, "500.00", 80, 5);
        add(11, ProductType.MOTHERBOARD, "150.00", 60, 5);   // SAVE: same score, $50 less
        add(12, ProductType.GPU, "420.00", 74, 5);           // SAVE: 6 points less, $80 less
        add(13, ProductType.GPU, "600.00", 92, 5);           // UPGRADE: +12 points for $100
        add(14, ProductType.GPU, "700.00", 99, 5);           // UPGRADE too dear: $200 > $150
        add(15, ProductType.CPU, "340.00", 75, 5);           // UPGRADE too small: only +5 points
        add(16, ProductType.MOTHERBOARD, "120.00", 60, 5);   // the fake rule engine says it doesn't fit
        add(17, ProductType.RAM, "50.00", 30, 5);            // SAVE too big a loss: 30 points
        add(18, ProductType.STORAGE, "60.00", 50, 0);        // out of stock
        add(19, ProductType.CASE, "70.00", 50, 5);           // SAVE: same score, $10 less
        add(20, ProductType.COOLER, "30.00", 50, 5);         // SAVE: same score, $10 less
        add(21, ProductType.PSU, "80.00", 50, 5);            // SAVE: same score, $10 less
        catalog = new Catalog("the catalog text", products);

        service = new TradeOffService(advisor, compatibilityService, optimizer, productRepository, catalogPrompt, limiter);
        lenient().when(compatibilityService.check(any())).thenAnswer(call -> fakeRuleEngine(call.getArgument(0)));
        lenient().when(productRepository.findAllById(any())).thenAnswer(call -> {
            Collection<Long> ids = call.getArgument(0);
            return ids.stream().map(products::get).toList();
        });
        lenient().when(catalogPrompt.build()).thenReturn(catalog);
        lenient().when(optimizer.keepsCapacity(any(), any())).thenReturn(true);
        // by default the optimizer has nothing to add, so these tests see only what the AI gave
        lenient().when(optimizer.optimize(any()))
                .thenReturn(new OptimizeResponse(new BigDecimal("1390.00"), List.of(), null));
    }

    @Test
    void fewAiSwaps_theOptimizerFillsTheEmptyPlaces_aiFirst_noDuplicates() {
        aiSays(swap(AiTradeOffs.Kind.UPGRADE, 8, 13));
        optimizerSays(new OptimizeResponse.Suggestion(OptimizeResponse.Kind.WORTH_UPGRADE, info(8), info(13), 1,
                        new BigDecimal("-100.00"), 12, "same swap as the AI's"),
                new OptimizeResponse.Suggestion(OptimizeResponse.Kind.SAME_PERFORMANCE, info(2), info(11), 1,
                        new BigDecimal("50.00"), 0, "The same performance score for $50.00 less."));

        TradeOffService.Advice advice = advise(null);

        assertThat(advice.source()).isEqualTo(Source.AI_AND_RULES);
        assertThat(advice.tradeOffs()).extracting(t -> t.kind() + " " + t.with().productId() + " " + t.reason())
                .containsExactly("SAVE 11 The same performance score for $50.00 less.", "UPGRADE 13 The AI's reason.");
    }

    // ---------- the AI's swaps that pass ----------

    @Test
    void validAiSwaps_areShown_withOurOwnNumbers_savesFirst() {
        aiSays(swap(AiTradeOffs.Kind.UPGRADE, 8, 13), swap(AiTradeOffs.Kind.SAVE, 2, 11), swap(AiTradeOffs.Kind.SAVE, 8, 12));

        TradeOffService.Advice advice = advise(null);

        assertThat(advice.source()).isEqualTo(Source.AI);
        assertThat(advice.tradeOffs()).extracting(t -> t.kind() + " " + t.replace().productId() + "->" + t.with().productId())
                .containsExactly("SAVE 8->12", "SAVE 2->11", "UPGRADE 8->13");   // most money saved first
        TradeOff upgrade = advice.tradeOffs().get(2);
        assertThat(upgrade.priceChange()).isEqualByComparingTo("100.00");
        assertThat(upgrade.scoreChange()).isEqualTo(12);
        assertThat(upgrade.reason()).isEqualTo("The AI's reason.");
        assertThat(advice.tradeOffs().get(0).priceChange()).isEqualByComparingTo("-80.00");
    }

    // ---------- the AI's swaps that are dropped ----------

    @Test
    void everySwapBreakingARule_isDropped() {
        aiSays(swap(AiTradeOffs.Kind.UPGRADE, 8, 14),   // $200 more: over the 10% cap
                swap(AiTradeOffs.Kind.UPGRADE, 1, 15),  // only 5 points more
                swap(AiTradeOffs.Kind.SAVE, 2, 16),     // doesn't fit (rule engine)
                swap(AiTradeOffs.Kind.SAVE, 3, 17),     // 30 points less
                swap(AiTradeOffs.Kind.SAVE, 4, 18),     // out of stock
                swap(AiTradeOffs.Kind.SAVE, 6, 13),     // a GPU instead of a case
                swap(AiTradeOffs.Kind.SAVE, 99, 11),    // product 99 is not in the build
                swap(AiTradeOffs.Kind.SAVE, 2, 999),    // product 999 is not in the catalog
                swap(AiTradeOffs.Kind.SAVE, 8, 13),     // called SAVE, but it costs more
                swap(AiTradeOffs.Kind.UPGRADE, 8, 12),  // called UPGRADE, but it is cheaper
                swap(AiTradeOffs.Kind.SAVE, 2, 11));    // the only good one

        assertThat(advise(null).tradeOffs()).extracting(t -> t.replace().productId() + "->" + t.with().productId())
                .containsExactly("2->11");
    }

    @Test
    void anAiUpgradeOfACaseOrPsu_isDropped_onlyCpuGpuRamStorageAreUpgrades() {
        add(22, ProductType.CASE, "100.00", 70, 5);   // +20 points for $20: fine by price, but a case isn't faster
        add(23, ProductType.PSU, "110.00", 70, 5);
        aiSays(swap(AiTradeOffs.Kind.UPGRADE, 6, 22), swap(AiTradeOffs.Kind.UPGRADE, 5, 23),
                swap(AiTradeOffs.Kind.UPGRADE, 8, 13));

        assertThat(advise(null).tradeOffs()).extracting(t -> t.with().productId()).containsExactly(13L);
    }

    @Test
    void anAiSaveWithASmallerDrive_isDropped() {
        add(24, ProductType.STORAGE, "30.00", 50, 5);   // same score, $50 less, but a smaller drive
        when(optimizer.keepsCapacity(products.get(4L), products.get(24L))).thenReturn(false);
        aiSays(swap(AiTradeOffs.Kind.SAVE, 4, 24), swap(AiTradeOffs.Kind.SAVE, 2, 11));

        assertThat(advise(null).tradeOffs()).extracting(t -> t.with().productId()).containsExactly(11L);
    }

    @Test
    void gaming_aSaveThatCutsTheGpu_isDropped() {
        aiSays(swap(AiTradeOffs.Kind.SAVE, 8, 12), swap(AiTradeOffs.Kind.SAVE, 2, 11));

        assertThat(advise(UseCase.GAMING).tradeOffs()).extracting(t -> t.with().productId()).containsExactly(11L);
    }

    @Test
    void theSameSwapTwice_isShownOnce_andAtMostThreeOfEachKind() {
        aiSays(swap(AiTradeOffs.Kind.SAVE, 2, 11), swap(AiTradeOffs.Kind.SAVE, 2, 11),
                swap(AiTradeOffs.Kind.SAVE, 8, 12), swap(AiTradeOffs.Kind.SAVE, 6, 19),
                swap(AiTradeOffs.Kind.SAVE, 7, 20), swap(AiTradeOffs.Kind.SAVE, 5, 21));

        assertThat(advise(null).tradeOffs()).extracting(t -> t.with().productId())
                .containsExactly(12L, 11L, 19L);   // the 3 biggest savings; the duplicate is gone
    }

    @Test
    void aBlankReason_getsOneWrittenByUs() {
        when(advisor.suggestTradeOffs(any(), any())).thenReturn(new AiTradeOffs(List.of(
                new AiTradeOff(AiTradeOffs.Kind.UPGRADE, 8, 13, "  "))));

        assertThat(advise(null).tradeOffs()).singleElement()
                .satisfies(t -> assertThat(t.reason()).isEqualTo("12 performance points more for only $100.00 more."));
    }

    // ---------- fallback to the plain-Java optimizer ----------

    @Test
    void aiDown_theOptimizerAnswers_markedRules() {
        when(advisor.suggestTradeOffs(any(), any())).thenThrow(ForgeAiException.unavailable(new RuntimeException("timeout")));
        optimizerSays(new OptimizeResponse.Suggestion(OptimizeResponse.Kind.WORTH_UPGRADE, info(8), info(13), 1,
                        new BigDecimal("-100.00"), 12, "12 performance points more for only $100.00 more."),
                new OptimizeResponse.Suggestion(OptimizeResponse.Kind.SAME_PERFORMANCE, info(2), info(11), 1,
                        new BigDecimal("50.00"), 0, "The same performance score for $50.00 less."));

        TradeOffService.Advice advice = advise(null);

        assertThat(advice.source()).isEqualTo(Source.RULES);
        assertThat(advice.tradeOffs()).extracting(t -> t.kind() + " " + t.priceChange())
                .containsExactly("SAVE -50.00", "UPGRADE 100.00");   // saving turned into a price change
    }

    @Test
    void aiGivesNothingUsable_theOptimizerAnswersToo() {
        aiSays(swap(AiTradeOffs.Kind.UPGRADE, 8, 14));   // over the cap: dropped, nothing left
        optimizerSays();

        TradeOffService.Advice advice = advise(null);

        assertThat(advice.source()).isEqualTo(Source.RULES);
        verify(optimizer).optimize(any());
    }

    // ---------- the manual builder's endpoint ----------

    @Test
    void advise_aBrokenBuild_is422_andUsesNoAiRequest() {
        OptimizeRequest broken = new OptimizeRequest(items(1, 16, 3, 4, 5, 6, 7, 8), null);

        assertThatThrownBy(() -> service.advise(5L, broken))
                .isInstanceOfSatisfying(UnprocessableException.class,
                        e -> assertThat(e.getProblems()).containsExactly("Board 16 doesn't fit."));
        verifyNoInteractions(limiter, advisor);
    }

    @Test
    void advise_countsAsAnAiRequest_andReturnsTheTradeOffs() {
        aiSays(swap(AiTradeOffs.Kind.SAVE, 2, 11));

        AdviceResponse result = service.advise(5L, new OptimizeRequest(items(BUILD), UseCase.GAMING, BUDGET));

        verify(limiter).checkAllowed(5L);
        assertThat(result.currentTotal()).isEqualByComparingTo("1390.00");
        assertThat(result.source()).isEqualTo(Source.AI);
        assertThat(result.tradeOffs()).singleElement().satisfies(t -> assertThat(t.kind()).isEqualTo(Kind.SAVE));
    }

    @Test
    void describe_givesTheAiTheBuild_theCap_andTheLimits() {
        String text = TradeOffService.describe(quantities(BUILD), products, BUDGET, true, UseCase.GAMING);

        assertThat(text).contains("Budget: $1500", "GAMING", "total $1390.00",
                "- id 8 | GPU | GPU 8 | $500.00 | performance 80 | x1",
                "at most $150.00 more", "at least 8 performance points higher", "at most 10 performance points lower");
        assertThat(TradeOffService.describe(quantities(BUILD), products, new BigDecimal("1390.00"), false, null))
                .contains("Budget: not given", "Use case: not given", "at most $139.00 more");
    }

    // ---------- helpers ----------

    private TradeOffService.Advice advise(UseCase useCase) {
        return service.forBuild(catalog, quantities(BUILD), fakeRuleEngine(items(BUILD)), BUDGET, useCase);
    }

    private void aiSays(AiTradeOff... swaps) {
        when(advisor.suggestTradeOffs(any(), any())).thenReturn(new AiTradeOffs(List.of(swaps)));
    }

    private void optimizerSays(OptimizeResponse.Suggestion... suggestions) {
        when(optimizer.optimize(any())).thenReturn(
                new OptimizeResponse(new BigDecimal("1390.00"), List.of(suggestions), null));
    }

    private static AiTradeOff swap(AiTradeOffs.Kind kind, long from, long to) {
        return new AiTradeOff(kind, from, to, "The AI's reason.");
    }

    /** Fake rules: board 16 doesn't fit. Everything else is compatible and complete. */
    private CompatibilityReport fakeRuleEngine(List<Item> items) {
        List<Issue> errors = new ArrayList<>();
        if (items.stream().anyMatch(i -> i.productId() == 16L)) {
            errors.add(Issue.error("SOCKET", "Board 16 doesn't fit.", 16L));
        }
        BigDecimal total = items.stream()
                .map(i -> products.get(i.productId()).getPrice().multiply(BigDecimal.valueOf(i.quantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new CompatibilityReport(errors.isEmpty(), true, errors, List.of(), List.of(), 400, total);
    }

    private static List<Item> items(long... ids) {
        return Arrays.stream(ids).mapToObj(id -> new Item(id, 1)).toList();
    }

    private static Map<Long, Integer> quantities(long... ids) {
        Map<Long, Integer> map = new LinkedHashMap<>();
        Arrays.stream(ids).forEach(id -> map.put(id, 1));
        return map;
    }

    private PartInfo info(long id) {
        Product p = products.get(id);
        return new PartInfo(p.getId(), p.getName(), p.getProductType(), p.getPrice(), p.getPerformanceScore());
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
        products.put(id, p);
    }
}

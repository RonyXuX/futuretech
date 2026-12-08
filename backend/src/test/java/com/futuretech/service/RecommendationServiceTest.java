package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Queue;
import java.util.stream.Collectors;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import com.futuretech.dto.forge.BuildCheckRequest.Item;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.RecommendRequest;
import com.futuretech.dto.forge.OptimizeResponse.PartInfo;
import com.futuretech.dto.forge.RecommendationResponse;
import com.futuretech.dto.forge.TradeOff;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.ForgeAiException;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.forge.Issue;
import com.futuretech.forge.ai.AiRecommendation;
import com.futuretech.forge.ai.AiRecommendation.AiBuild;
import com.futuretech.forge.ai.AiRecommendation.AiPart;
import com.futuretech.forge.ai.BuildAdvisor;
import com.futuretech.forge.ai.UseCase;
import com.futuretech.service.CatalogPrompt.Catalog;

/**
 * The AI is replaced by a fake that returns prepared answers, so every path (valid, invented product,
 * incompatible, over budget, fixed on the retry, still broken, AI down) is tested without API calls.
 */
@ExtendWith(MockitoExtension.class)
class RecommendationServiceTest {

    private static final Long USER_ID = 5L;
    private static final BigDecimal BUDGET = new BigDecimal("1500");

    @Mock private CatalogPrompt catalogPrompt;
    @Mock private CompatibilityService compatibilityService;
    @Mock private RecommendationLimiter limiter;
    @Mock private TradeOffService tradeOffService;   // has its own tests; here: it is asked, and its answer is passed on
    @Mock private RuleBasedBuilder ruleBasedBuilder; // has its own tests; here: when it is used instead of the AI

    /** What the fake AI answers, in order; it also records every feedback it got. */
    private final Queue<Object> answers = new LinkedList<>();
    private final List<String> feedbacks = new ArrayList<>();
    private RecommendationService service;

    // catalog: id -> product. 9 is a board with the wrong socket (the fake rule engine reports it)
    private final Map<Long, Product> catalog = Map.ofEntries(
            product(1, ProductType.CPU, "300.00", 5), product(2, ProductType.MOTHERBOARD, "200.00", 5),
            product(3, ProductType.RAM, "100.00", 5), product(4, ProductType.STORAGE, "80.00", 5),
            product(5, ProductType.PSU, "90.00", 5), product(6, ProductType.CASE, "80.00", 5),
            product(7, ProductType.COOLER, "40.00", 5), product(8, ProductType.GPU, "500.00", 5),
            product(9, ProductType.MOTHERBOARD, "150.00", 5), product(10, ProductType.GPU, "1400.00", 1));

    /** CPU, board, RAM, SSD, PSU, case, cooler, GPU: $1390, compatible and complete. */
    private static final long[] GOOD = {1, 2, 3, 4, 5, 6, 7, 8};
    /** The same without a GPU: $890 (the fake CPU has integrated graphics). */
    private static final long[] NO_GPU = {1, 2, 3, 4, 5, 6, 7};

    private static final TradeOff A_TRADE_OFF = new TradeOff(TradeOff.Kind.SAVE,
            new PartInfo(2L, "Board", ProductType.MOTHERBOARD, new BigDecimal("200.00"), 60),
            new PartInfo(11L, "Cheaper board", ProductType.MOTHERBOARD, new BigDecimal("150.00"), 60),
            1, new BigDecimal("-50.00"), 0, "Same performance, $50 less.");

    @BeforeEach
    void setUp() {
        BuildAdvisor fakeAi = (catalogText, request, feedback) -> {
            if (feedback != null) {
                feedbacks.add(feedback);
            }
            Object next = answers.remove();
            if (next instanceof RuntimeException e) {
                throw e;
            }
            return (AiRecommendation) next;
        };
        service = new RecommendationService(fakeAi, catalogPrompt, compatibilityService, limiter, tradeOffService,
                ruleBasedBuilder);
        lenient().when(catalogPrompt.build()).thenReturn(new Catalog("the catalog text", catalog));
        lenient().when(compatibilityService.check(any())).thenAnswer(call -> fakeRuleEngine(call.getArgument(0)));
        lenient().when(tradeOffService.forBuild(any(), any(), any(), any(), any()))
                .thenReturn(new TradeOffService.Advice(List.of(A_TRADE_OFF), TradeOff.Source.AI));
        lenient().when(tradeOffService.rulesOnly(any(), any(), any()))
                .thenReturn(new TradeOffService.Advice(List.of(A_TRADE_OFF), TradeOff.Source.RULES));
    }

    // ---------- happy path: one build + its trade-offs ----------

    @Test
    void validFirstAnswer_isShownWithItsTradeOffs_withoutARetry() {
        answers.add(answer(build("Balanced", GOOD)));

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.retried()).isFalse();
        assertThat(feedbacks).isEmpty();
        assertThat(result.withinBudget()).isTrue();
        assertThat(result.message()).isNull();
        assertThat(result.build().name()).isEqualTo("Balanced");
        assertThat(result.build().items()).hasSize(8);
        assertThat(result.build().report().totalPrice()).isEqualByComparingTo("1390.00");
        assertThat(result.tradeOffs()).containsExactly(A_TRADE_OFF);
        assertThat(result.tradeOffSource()).isEqualTo(TradeOff.Source.AI);
        assertThat(result.buildSource()).isEqualTo(RecommendationResponse.BuildSource.AI);
        verifyNoInteractions(ruleBasedBuilder);
    }

    @Test
    void theTradeOffsAreAskedForThisBuild_budgetAndUseCase() {
        answers.add(answer(build("Balanced", GOOD)));

        service.recommend(USER_ID, request());

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<Long, Integer>> build = ArgumentCaptor.forClass(Map.class);
        verify(tradeOffService).forBuild(any(), build.capture(), any(), eq(BUDGET), eq(UseCase.GAMING));
        assertThat(build.getValue()).containsOnlyKeys(1L, 2L, 3L, 4L, 5L, 6L, 7L, 8L);
    }

    @Test
    void severalBuildsWithinBudget_theOneUsingTheMoneyBestIsShown() {
        answers.add(answer(build("Cheap", NO_GPU), build("Full", GOOD)));

        assertThat(service.recommend(USER_ID, request()).build().name()).isEqualTo("Full");
    }

    @Test
    void aGoodBuildAndABrokenSpare_needNoRetry() {
        answers.add(answer(build("Good one", GOOD), build("Bad one", 999)));

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.retried()).isFalse();
        assertThat(result.build().name()).isEqualTo("Good one");
    }

    // ---------- the one retry ----------

    @Test
    void inventedProductId_isSentBackOnce_andTheFixedBuildIsShown() {
        answers.add(answer(build("Made up", 1, 2, 3, 4, 5, 6, 7, 999)));
        answers.add(answer(build("Fixed", GOOD)));

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.retried()).isTrue();
        assertThat(result.build().name()).isEqualTo("Fixed");
        assertThat(feedbacks).singleElement().asString().contains("Product 999 is not in the catalog");
    }

    @Test
    void incompatibleBuild_getsTheRuleEngineMessageAsFeedback() {
        answers.add(answer(build("Wrong board", 1, 9, 3, 4, 5, 6, 7, 8)));
        answers.add(answer(build("Fixed", GOOD)));

        service.recommend(USER_ID, request());

        assertThat(feedbacks).singleElement().asString().contains("socket");
    }

    @Test
    void overBudget_isAProblem_withTheExactAmountToCut() {
        answers.add(answer(build("Too expensive", 1, 2, 3, 4, 5, 6, 7, 10)));   // $2290
        answers.add(answer(build("Fixed", GOOD)));

        service.recommend(USER_ID, request());

        assertThat(feedbacks).singleElement().asString().contains("$790.00 over the budget of $1500");
    }

    // ---------- nothing fits the budget: the closest build above it ----------

    @Test
    void stillOverBudgetAfterTheRetry_showsTheClosestBuild_withAMessage() {
        answers.add(answer(build("Too expensive", 1, 2, 3, 4, 5, 6, 7, 10)));   // $2290
        answers.add(answer(build("Cheaper but still over", GOOD)));            // $1390

        RecommendationResponse result = service.recommend(USER_ID, request("1000"));

        assertThat(result.withinBudget()).isFalse();
        assertThat(result.build().name()).isEqualTo("Cheaper but still over");
        assertThat(result.message()).isEqualTo(
                "No compatible PC fits your budget of $1000.00. The closest ForgeAI could build costs $1390.00 ($390.00 more).");
        assertThat(result.tradeOffs()).containsExactly(A_TRADE_OFF);   // trade-offs help here too
    }

    @Test
    void aBuildWithinTheBudget_alwaysWinsOverAnOverBudgetOne() {
        answers.add(answer(build("Too expensive", 1, 2, 3, 4, 5, 6, 7, 10)));   // $2290
        answers.add(answer(build("Fits", GOOD)));                               // $1390

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.withinBudget()).isTrue();
        assertThat(result.build().name()).isEqualTo("Fits");
    }

    @Test
    void anImpossibleBudget_isNotRefused_theCustomerSeesWhatItReallyCosts() {
        answers.add(answer(build("Cheapest gaming PC", GOOD)));
        answers.add(answer(build("Cheapest gaming PC", GOOD)));

        RecommendationResponse result = service.recommend(USER_ID, request("300"));

        assertThat(result.withinBudget()).isFalse();
        assertThat(result.build().report().totalPrice()).isEqualByComparingTo("1390.00");
        assertThat(result.message()).contains("$300.00").contains("$1090.00 more");
    }

    @Test
    void retryFails_butTheFirstAnswerWasOnlyOverBudget_thatBuildIsStillShown() {
        answers.add(answer(build("Over", GOOD)));   // $1390 for $1000
        answers.add(ForgeAiException.unavailable(new RuntimeException("timeout")));

        RecommendationResponse result = service.recommend(USER_ID, request("1000"));

        assertThat(result.retried()).isTrue();
        assertThat(result.withinBudget()).isFalse();
        assertThat(result.build().name()).isEqualTo("Over");
    }

    @Test
    void brokenBuildsAreNeverShown_theRuleEngineBuildsInstead() {
        answers.add(answer(build("Wrong socket", 1, 9, 3, 4, 5, 6, 7, 8)));     // incompatible
        answers.add(answer(build("Made up", 999)));
        ruleEngineBuilds(GOOD);

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.buildSource()).isEqualTo(RecommendationResponse.BuildSource.RULES);
        assertThat(result.build().items()).extracting(RecommendationResponse.Line::productId)
                .containsExactly(1L, 2L, 3L, 4L, 5L, 6L, 7L, 8L);
        assertThat(feedbacks).hasSize(1);   // the AI still got its ONE retry first
    }

    @Test
    void missingGpu_feedbackExplainsWhy() {
        answers.add(answer(build("No graphics", 1, 2, 3, 4, 5, 6, 7)));
        answers.add(answer(build("Fixed", GOOD)));
        // this one call: the CPU has no integrated graphics, so the rule engine reports the GPU as missing
        doAnswer(call -> {
            List<Item> items = call.getArgument(0);
            CompatibilityReport real = fakeRuleEngine(items);
            boolean hasGpu = items.stream().anyMatch(i -> i.productId() == 8L);
            return hasGpu ? real : new CompatibilityReport(true, false, List.of(), List.of(),
                    List.of(ProductType.GPU), real.estimatedWattage(), real.totalPrice());
        }).when(compatibilityService).check(any());

        service.recommend(USER_ID, request());

        assertThat(feedbacks).singleElement().asString()
                .contains("Missing parts: GPU.")
                .contains("no integrated graphics");
    }

    @Test
    void missingParts_isAProblem() {
        answers.add(answer(build("No RAM", 1, 2, 4, 5, 6, 7, 8)));
        answers.add(answer(build("Fixed", GOOD)));

        service.recommend(USER_ID, request());

        assertThat(feedbacks).singleElement().asString().contains("Missing parts: RAM");
    }

    @Test
    void moreThanInStock_isAProblem() {
        answers.add(answer(new AiBuild("Two of the last GPU", "", List.of(
                new AiPart(1, 1), new AiPart(10, 2)))));
        answers.add(answer(build("Fixed", GOOD)));

        service.recommend(USER_ID, request());

        assertThat(feedbacks).singleElement().asString().contains("only 1 in stock");
    }

    @Test
    void wrongBuildShape_fromTheRuleEngine_isAProblemToo() {
        doThrow(new InvalidInputException("items", "A build can have only one CPU."))
                .when(compatibilityService).check(List.of(new Item(1L, 2)));
        answers.add(answer(new AiBuild("Two CPUs", "", List.of(new AiPart(1, 2)))));
        answers.add(answer(build("Fixed", GOOD)));

        service.recommend(USER_ID, request());

        assertThat(feedbacks).singleElement().asString().contains("only one CPU");
    }

    @Test
    void stillBrokenAfterTheRetry_noThirdTry_theRuleEngineBuilds() {
        answers.add(answer(build("Made up", 999)));
        answers.add(answer(build("Still made up", 998)));
        ruleEngineBuilds(GOOD);

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(feedbacks).hasSize(1);   // only ONE retry, never a loop
        assertThat(result.buildSource()).isEqualTo(RecommendationResponse.BuildSource.RULES);
        assertThat(result.tradeOffSource()).isEqualTo(TradeOff.Source.RULES);
        verify(limiter, never()).giveBack(any());   // the AI did answer twice
    }

    @Test
    void emptyAnswer_getsOneRetry() {
        answers.add(new AiRecommendation(List.of()));
        answers.add(answer(build("Fixed", GOOD)));

        assertThat(service.recommend(USER_ID, request()).retried()).isTrue();
        assertThat(feedbacks).singleElement().asString().contains("no builds");
    }

    // ---------- failures ----------

    @Test
    void aiDown_theRuleEngineBuildsThePc_withTheOptimizersTradeOffs() {
        answers.add(ForgeAiException.unavailable(new RuntimeException("no API key")));
        ruleEngineBuilds(GOOD);

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.buildSource()).isEqualTo(RecommendationResponse.BuildSource.RULES);
        assertThat(result.withinBudget()).isTrue();
        assertThat(result.message()).isNull();
        assertThat(result.retried()).isFalse();
        assertThat(result.build().name()).isEqualTo(RuleBasedBuilder.name(UseCase.GAMING));
        assertThat(result.build().items()).hasSize(8);
        assertThat(result.tradeOffSource()).isEqualTo(TradeOff.Source.RULES);
        verify(ruleBasedBuilder).build(any(), eq(BUDGET), eq(UseCase.GAMING));
        // the AI just failed: its trade-offs are not asked for (another long wait for nothing)
        verify(tradeOffService, never()).forBuild(any(), any(), any(), any(), any());
        verify(limiter).giveBack(USER_ID);   // our provider's outage doesn't cost the customer a try
    }

    @Test
    void aiDown_andTheRuleBuildCostsMore_saysHowMuchMore() {
        answers.add(ForgeAiException.unavailable(new RuntimeException("busy")));
        ruleEngineBuilds(GOOD);   // $1390

        RecommendationResponse result = service.recommend(USER_ID, request("1000"));

        assertThat(result.withinBudget()).isFalse();
        assertThat(result.message()).contains("$1000.00").contains("$390.00 more");
    }

    @Test
    void aiDown_andTheCatalogCantMakeAnyPc_givesThe422() {
        answers.add(ForgeAiException.unavailable(new RuntimeException("busy")));
        when(ruleBasedBuilder.build(any(), any(), any())).thenReturn(Optional.empty());

        RecommendRequest gamingRequest = request();
        assertThatThrownBy(() -> service.recommend(USER_ID, gamingRequest))
                .isInstanceOfSatisfying(ForgeAiException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT));
    }

    @Test
    void aiAnsweredButTheRetryFailed_theRequestStillCounts() {
        answers.add(answer(build("Over", GOOD)));
        answers.add(ForgeAiException.unavailable(new RuntimeException("timeout")));

        service.recommend(USER_ID, request("1000"));

        verify(limiter, never()).giveBack(any());
    }

    @Test
    void rateLimited_neverCallsTheAi() {
        doThrow(ForgeAiException.tooManyRequests(Duration.ofMinutes(10))).when(limiter).checkAllowed(USER_ID);

        RecommendRequest gamingRequest = request();
        assertThatThrownBy(() -> service.recommend(USER_ID, gamingRequest)).isInstanceOf(ForgeAiException.class);
        assertThat(answers).isEmpty();   // nothing was prepared, and nothing was asked for
    }

    // ---------- prompt text ----------

    @Test
    void describe_containsBudgetUseCaseAndQuotedPreferences() {
        String text = RecommendationService.describe(
                new RecommendRequest(BUDGET, UseCase.EDITING, "  quiet, white case "));

        assertThat(text).contains("$1500", "EDITING", UseCase.EDITING.guidance(), "\"\"\"quiet, white case\"\"\"");
        assertThat(text).contains("Give exactly 1 build");
        assertThat(RecommendationService.describe(new RecommendRequest(BUDGET, UseCase.OFFICE, null)))
                .contains("preferences (wishes only): none");
    }

    // ---------- helpers ----------

    /** The fake rule engine's build for these product ids, as RuleBasedBuilder would return it. */
    private void ruleEngineBuilds(long... ids) {
        Map<Long, Integer> parts = new LinkedHashMap<>();
        Arrays.stream(ids).forEach(id -> parts.put(id, 1));
        CompatibilityReport report = fakeRuleEngine(Arrays.stream(ids).mapToObj(id -> new Item(id, 1)).toList());
        when(ruleBasedBuilder.build(any(), any(), any()))
                .thenReturn(Optional.of(new RuleBasedBuilder.Result(parts, report)));
    }

    /**
     * A tiny stand-in for the real rule engine (which has its own tests): board 9 has the wrong socket,
     * RAM (3) is required, and a GPU is optional because the fake CPU has integrated graphics.
     */
    private CompatibilityReport fakeRuleEngine(List<Item> items) {
        List<Long> ids = items.stream().map(Item::productId).toList();
        List<Issue> errors = ids.contains(9L)
                ? List.of(Issue.error("SOCKET", "CPU 1 needs socket AM5, but board 9 has socket LGA1700.", 1L, 9L))
                : List.of();
        List<ProductType> missing = Arrays.stream(new long[] {1, 3, 4, 5, 6, 7})
                .filter(id -> !ids.contains(id))
                .mapToObj(id -> catalog.get(id).getProductType())
                .collect(Collectors.toCollection(ArrayList::new));
        if (!ids.contains(2L) && !ids.contains(9L)) {
            missing.add(1, ProductType.MOTHERBOARD);
        }
        BigDecimal total = items.stream()
                .map(i -> catalog.get(i.productId()).getPrice().multiply(BigDecimal.valueOf(i.quantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new CompatibilityReport(errors.isEmpty(), missing.isEmpty(), errors, List.of(), missing, 470, total);
    }

    private static RecommendRequest request() {
        return new RecommendRequest(BUDGET, UseCase.GAMING, "quiet");
    }

    private static RecommendRequest request(String budget) {
        return new RecommendRequest(new BigDecimal(budget), UseCase.GAMING, "quiet");
    }

    private static AiRecommendation answer(AiBuild... builds) {
        return new AiRecommendation(List.of(builds));
    }

    private static AiBuild build(String name, long... ids) {
        return new AiBuild(name, "Because it fits.", Arrays.stream(ids).mapToObj(id -> new AiPart(id, 1)).toList());
    }

    private static Map.Entry<Long, Product> product(long id, ProductType type, String price, int stock) {
        Product p = new Product();
        p.setId(id);
        p.setSku("FT-TEST-" + id);
        p.setName(type + " " + id);
        p.setProductType(type);
        p.setPrice(new BigDecimal(price));
        p.setStockQuantity(stock);
        p.setActive(true);
        return Map.entry(id, p);
    }
}

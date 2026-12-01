package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.stream.Collectors;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import com.futuretech.dto.forge.BuildCheckRequest.Item;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.RecommendRequest;
import com.futuretech.dto.forge.RecommendationResponse;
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
        service = new RecommendationService(fakeAi, catalogPrompt, compatibilityService, limiter);
        lenient().when(catalogPrompt.build()).thenReturn(new Catalog("the catalog text", catalog));
        lenient().when(compatibilityService.check(any())).thenAnswer(call -> fakeRuleEngine(call.getArgument(0)));
    }

    // ---------- happy path ----------

    // A $1390, B $890 (no GPU: the fake CPU has integrated graphics), C $970 (two drives), D $990 (two RAM kits)
    private static final AiBuild A = build("A", GOOD);
    private static final AiBuild B = build("B", 1, 2, 3, 4, 5, 6, 7);
    private static final AiBuild C = new AiBuild("C", "", List.of(new AiPart(1, 1), new AiPart(2, 1),
            new AiPart(3, 1), new AiPart(4, 2), new AiPart(5, 1), new AiPart(6, 1), new AiPart(7, 1)));
    private static final AiBuild D = new AiBuild("D", "", List.of(new AiPart(1, 1), new AiPart(2, 1),
            new AiPart(3, 2), new AiPart(4, 1), new AiPart(5, 1), new AiPart(6, 1), new AiPart(7, 1)));

    @Test
    void threeValidBuilds_noRetry_tieredCheapestBalancedPerformance() {
        answers.add(answer(A, B, C));

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.retried()).isFalse();
        assertThat(feedbacks).isEmpty();
        assertThat(result.withinBudget()).isTrue();
        assertThat(result.builds()).extracting(b -> b.tier() + " " + b.name())
                .containsExactly("CHEAPEST B", "BALANCED C", "PERFORMANCE A");
        assertThat(result.builds().get(2).report().totalPrice()).isEqualByComparingTo("1390.00");
    }

    @Test
    void atMostThreeBuilds_areChecked_extraOnesAreIgnored() {
        answers.add(answer(A, B, C, D));

        assertThat(service.recommend(USER_ID, request()).builds())
                .extracting(RecommendationResponse.RecommendedBuild::name).containsExactly("B", "C", "A");
    }

    @Test
    void fewerThanThreeBuilds_getsTheRetry_toCompleteTheSet() {
        answers.add(answer(A));
        answers.add(answer(A, B, C));

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.retried()).isTrue();
        assertThat(result.builds()).extracting(RecommendationResponse.RecommendedBuild::tier)
                .containsExactly(Tier.CHEAPEST, Tier.BALANCED, Tier.PERFORMANCE);
    }

    @Test
    void thePerformanceBuild_mayGoUpTo10PercentOverTheBudget() {
        answers.add(answer(A, B, C));   // A costs $1390

        RecommendationResponse result = service.recommend(USER_ID, request("1300"));   // limit $1430

        assertThat(result.withinBudget()).isTrue();
        assertThat(result.builds()).extracting(b -> b.tier() + " " + b.name())
                .containsExactly("CHEAPEST B", "BALANCED C", "PERFORMANCE A");
    }

    @Test
    void fewerThanThreeWithinTheLimit_isFilledUpWithTheNextCheapestWorkingBuild() {
        answers.add(answer(A, B, D));   // budget $950: B $890 fits, D $990 uses the stretch, A $1390 is over it
        answers.add(answer(A, B, D));

        RecommendationResponse result = service.recommend(USER_ID, request("950"));   // limit $1045

        // the customer still gets 3 builds; tiers follow the price, the real prices are in the reports
        assertThat(result.withinBudget()).isTrue();
        assertThat(result.builds()).extracting(b -> b.tier() + " " + b.name())
                .containsExactly("CHEAPEST B", "BALANCED D", "PERFORMANCE A");
    }

    @Test
    void theAiOnlyEverGivingOneWorkingBuild_showsThatOne() {
        answers.add(answer(B, build("Made up", 999)));
        answers.add(answer(build("Still made up", 998)));

        assertThat(service.recommend(USER_ID, request()).builds())
                .extracting(b -> b.tier() + " " + b.name()).containsExactly("CHEAPEST B");
    }

    @Test
    void stretchLimit_isTheBudgetPlus10Percent_inCents() {
        assertThat(RecommendationService.stretchLimit(new BigDecimal("1500"))).isEqualByComparingTo("1650.00");
        assertThat(RecommendationService.stretchLimit(new BigDecimal("999.99"))).isEqualByComparingTo("1099.99");
    }

    // ---------- the one retry ----------

    @Test
    void inventedProductId_isSentBackOnce_andTheFixedBuildIsShown() {
        answers.add(answer(build("Made up", 1, 2, 3, 4, 5, 6, 7, 999)));
        answers.add(answer(build("Fixed", GOOD)));

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.retried()).isTrue();
        assertThat(result.builds()).extracting(RecommendationResponse.RecommendedBuild::name).containsExactly("Fixed");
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
    void overBudget_isAProblem() {
        answers.add(answer(build("Too expensive", 1, 2, 3, 4, 5, 6, 7, 10)));   // $2290
        answers.add(answer(build("Fixed", GOOD)));

        service.recommend(USER_ID, request());

        assertThat(feedbacks).singleElement().asString().contains("$640.00 over the most any build may cost ($1650.00)");
    }

    // ---------- nothing fits the budget: the closest builds above it ----------

    @Test
    void stillOverBudgetAfterTheRetry_showsTheClosestBuilds_cheapestFirst_withAMessage() {
        answers.add(answer(build("Too expensive", 1, 2, 3, 4, 5, 6, 7, 10)));   // $2290
        answers.add(answer(build("Cheaper but still over", GOOD)));            // $1390

        RecommendationResponse result = service.recommend(USER_ID, request("1000"));

        assertThat(result.withinBudget()).isFalse();
        assertThat(result.builds()).extracting(RecommendationResponse.RecommendedBuild::name)
                .containsExactly("Cheaper but still over", "Too expensive");
        assertThat(result.message()).isEqualTo(
                "No compatible PC fits your budget of $1000.00. The closest ForgeAI could build costs $1390.00 ($390.00 more).");
    }

    @Test
    void aBuildWithinTheBudget_comesFirst_andAnOverBudgetOneOnlyFillsUp() {
        answers.add(answer(build("Too expensive", 1, 2, 3, 4, 5, 6, 7, 10)));   // $2290, over $1500 + 10%
        answers.add(answer(build("Fits", GOOD)));                               // $1390

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.withinBudget()).isTrue();
        assertThat(result.message()).isNull();
        assertThat(result.builds()).extracting(b -> b.tier() + " " + b.name())
                .containsExactly("CHEAPEST Fits", "PERFORMANCE Too expensive");
    }

    @Test
    void anImpossibleBudget_isNotRefused_theCustomerSeesWhatItReallyCosts() {
        answers.add(answer(build("Cheapest gaming PC", GOOD)));
        answers.add(answer(build("Cheapest gaming PC", GOOD)));   // the AI can't do better: shown once

        RecommendationResponse result = service.recommend(USER_ID, request("300"));

        assertThat(result.withinBudget()).isFalse();
        assertThat(result.builds()).singleElement().satisfies(b ->
                assertThat(b.report().totalPrice()).isEqualByComparingTo("1390.00"));
        assertThat(result.message()).contains("$300.00").contains("$1090.00 more");
    }

    @Test
    void brokenBuildsAreNeverAFallback_onlyOverBudgetOnes() {
        answers.add(answer(build("Wrong socket", 1, 9, 3, 4, 5, 6, 7, 8)));     // incompatible
        answers.add(answer(build("Made up", 999)));

        RecommendRequest lowBudget = request("1000");
        assertThatThrownBy(() -> service.recommend(USER_ID, lowBudget))
                .isInstanceOfSatisfying(ForgeAiException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT));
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
    void stillBrokenAfterTheRetry_givesAClear422() {
        answers.add(answer(build("Made up", 999)));
        answers.add(answer(build("Still made up", 998)));

        RecommendRequest gamingRequest = request();
        assertThatThrownBy(() -> service.recommend(USER_ID, gamingRequest))
                .isInstanceOfSatisfying(ForgeAiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
                    assertThat(e.getMessage()).contains("$1500");
                });
        assertThat(feedbacks).hasSize(1);   // only ONE retry, never a loop
    }

    @Test
    void retryFails_butAFirstBuildPassed_thatBuildIsStillShown() {
        answers.add(answer(build("Good one", GOOD), build("Bad one", 999)));
        answers.add(ForgeAiException.unavailable(new RuntimeException("timeout")));

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.retried()).isTrue();
        assertThat(result.builds()).extracting(RecommendationResponse.RecommendedBuild::name).containsExactly("Good one");
    }

    @Test
    void sameBuildAgainInTheRetry_isShownOnce() {
        answers.add(answer(build("Good one", GOOD), build("Bad one", 999)));
        answers.add(answer(build("Good one", GOOD), build("Now fixed", 1, 2, 3, 4, 5, 6, 7)));  // no GPU: CPU has iGPU in the fake

        RecommendationResponse result = service.recommend(USER_ID, request());

        assertThat(result.builds()).extracting(RecommendationResponse.RecommendedBuild::name)
                .containsExactly("Now fixed", "Good one");   // cheapest first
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
    void aiDownOnTheFirstCall_givesThe503() {
        answers.add(ForgeAiException.unavailable(new RuntimeException("no API key")));

        RecommendRequest gamingRequest = request();
        assertThatThrownBy(() -> service.recommend(USER_ID, gamingRequest))
                .isInstanceOfSatisfying(ForgeAiException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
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
        assertThat(text).contains("CHEAPEST", "BALANCED", "PERFORMANCE", "Total at most $1650.00 (up to 10% over the budget)");
        assertThat(RecommendationService.describe(new RecommendRequest(BUDGET, UseCase.OFFICE, null)))
                .contains("preferences (wishes only): none");
    }

    // ---------- helpers ----------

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

package com.futuretech.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.futuretech.config.SecurityConfig;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.OptimizeResponse.PartInfo;
import com.futuretech.dto.forge.RecommendationResponse;
import com.futuretech.dto.forge.TradeOff;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.ForgeAiException;
import com.futuretech.service.BudgetOptimizerService;
import com.futuretech.service.CompatibilityService;
import com.futuretech.service.RecommendationLimiter;
import com.futuretech.service.RecommendationService;
import com.futuretech.service.TradeOffService;
import com.futuretech.support.TestSecurity;

@WebMvcTest(ForgeController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = TestSecurity.JWT_SECRET_PROPERTY)
class ForgeRecommendControllerTest {

    private static final String REQUEST = """
            { "budget": 1500, "useCase": "GAMING", "preferences": "quiet, white case" }""";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private RecommendationService recommendationService;

    @MockitoBean
    private BudgetOptimizerService budgetOptimizerService;

    @MockitoBean
    private TradeOffService tradeOffService;

    @MockitoBean
    private RecommendationLimiter limiter;

    @MockitoBean
    private CompatibilityService compatibilityService;

    @Test
    void guests_getA401_becauseEveryCallCostsMoney() throws Exception {
        mockMvc.perform(post("/api/forge/recommend").contentType(MediaType.APPLICATION_JSON).content(REQUEST))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(recommendationService);
    }

    @Test
    void aVeryLowBudget_isNotRefused_theServiceAnswersWithTheClosestBuild() throws Exception {
        when(recommendationService.recommend(eq(5L), any())).thenReturn(new RecommendationResponse(
                response().build(), List.of(), TradeOff.Source.RULES, true, false,
                "No compatible PC fits your budget of $300.00.", RecommendationResponse.BuildSource.AI));

        mockMvc.perform(post("/api/forge/recommend").with(customer()).contentType(MediaType.APPLICATION_JSON)
                        .content(REQUEST.replace("1500", "300")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.withinBudget").value(false))
                .andExpect(jsonPath("$.message").value("No compatible PC fits your budget of $300.00."));
    }

    @Test
    void loggedIn_getsTheBuilds_forTheUserInTheToken() throws Exception {
        when(recommendationService.recommend(eq(5L), any())).thenReturn(response());

        mockMvc.perform(post("/api/forge/recommend").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(REQUEST))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.build.name").value("Balanced 1440p gaming PC"))
                .andExpect(jsonPath("$.build.items[0].productId").value(1))
                .andExpect(jsonPath("$.build.report.compatible").value(true))
                .andExpect(jsonPath("$.tradeOffs[0].kind").value("UPGRADE"))
                .andExpect(jsonPath("$.tradeOffs[0].priceChange").value(100.00))
                .andExpect(jsonPath("$.tradeOffs[0].scoreChange").value(12))
                .andExpect(jsonPath("$.tradeOffSource").value("AI"))
                .andExpect(jsonPath("$.retried").value(false));

        verify(recommendationService).recommend(eq(5L), any());
    }

    @Test
    void zeroOrNegativeBudget_returns400_withoutCallingTheAi() throws Exception {
        mockMvc.perform(post("/api/forge/recommend").with(customer()).contentType(MediaType.APPLICATION_JSON)
                        .content(REQUEST.replace("1500", "0")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.budget").exists());
        verifyNoInteractions(recommendationService);
    }

    @Test
    void missingUseCase_returns400() throws Exception {
        mockMvc.perform(post("/api/forge/recommend").with(customer()).contentType(MediaType.APPLICATION_JSON)
                        .content("{ \"budget\": 1500 }"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.useCase").exists());
    }

    @Test
    void unknownUseCase_returns400() throws Exception {
        mockMvc.perform(post("/api/forge/recommend").with(customer()).contentType(MediaType.APPLICATION_JSON)
                        .content(REQUEST.replace("GAMING", "MINING")))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(recommendationService);
    }

    @Test
    void preferencesLongerThan500_returns400() throws Exception {
        mockMvc.perform(post("/api/forge/recommend").with(customer()).contentType(MediaType.APPLICATION_JSON)
                        .content(REQUEST.replace("quiet, white case", "x".repeat(501))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.preferences").exists());
    }

    @Test
    void aiDown_returns503_withTheFallbackMessage_andNoInternalDetails() throws Exception {
        when(recommendationService.recommend(eq(5L), any()))
                .thenThrow(ForgeAiException.unavailable(new RuntimeException("secret internal API error")));

        mockMvc.perform(post("/api/forge/recommend").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(REQUEST))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.detail").value(containsString("manual builder")))
                .andExpect(jsonPath("$.detail").value(not(
                        containsString("secret"))));
    }

    @Test
    void noValidBuild_returns422() throws Exception {
        when(recommendationService.recommend(eq(5L), any()))
                .thenThrow(ForgeAiException.noValidBuild(new BigDecimal("1500")));

        mockMvc.perform(post("/api/forge/recommend").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(REQUEST))
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    void tooManyRequests_returns429_withRetryAfter() throws Exception {
        when(recommendationService.recommend(eq(5L), any()))
                .thenThrow(ForgeAiException.tooManyRequests(Duration.ofMinutes(40)));

        mockMvc.perform(post("/api/forge/recommend").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(REQUEST))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "2400"));
    }

    private static RequestPostProcessor customer() {
        return jwt().jwt(j -> j.subject("5")).authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"));
    }

    private static RecommendationResponse response() {
        CompatibilityReport report = new CompatibilityReport(true, true, List.of(), List.of(), List.of(), 470,
                new BigDecimal("1390.00"));
        RecommendationResponse.RecommendedBuild build = new RecommendationResponse.RecommendedBuild(
                "Balanced 1440p gaming PC", "Strong GPU for 1440p.",
                List.of(new RecommendationResponse.Line(1L, "FT-CPU-001", "AMD Ryzen 5 9600X", ProductType.CPU, 1,
                        new BigDecimal("204.99"), new BigDecimal("204.99"))),
                report);
        TradeOff upgrade = new TradeOff(TradeOff.Kind.UPGRADE,
                new PartInfo(33L, "RX 9070 GRE", ProductType.GPU, new BigDecimal("549.99"), 74),
                new PartInfo(34L, "RTX 5070", ProductType.GPU, new BigDecimal("649.99"), 86),
                1, new BigDecimal("100.00"), 12, "12 more points for $100.");
        return new RecommendationResponse(build, List.of(upgrade), TradeOff.Source.AI, false, true, null,
                RecommendationResponse.BuildSource.AI);
    }
}

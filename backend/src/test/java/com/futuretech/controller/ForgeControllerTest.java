package com.futuretech.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.futuretech.config.SecurityConfig;
import com.futuretech.dto.forge.AdviceResponse;
import com.futuretech.dto.forge.AiQuota;
import com.futuretech.dto.forge.BuildCheckRequest;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.OptimizeRequest;
import com.futuretech.dto.forge.OptimizeResponse;
import com.futuretech.dto.forge.OptimizeResponse.Kind;
import com.futuretech.dto.forge.OptimizeResponse.PartInfo;
import com.futuretech.dto.forge.OptimizeResponse.Suggestion;
import com.futuretech.dto.forge.TradeOff;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.UnprocessableException;
import com.futuretech.forge.Issue;
import com.futuretech.forge.ai.UseCase;
import com.futuretech.service.BudgetOptimizerService;
import com.futuretech.service.CompatibilityService;
import com.futuretech.service.RecommendationLimiter;
import com.futuretech.service.RecommendationService;
import com.futuretech.service.TradeOffService;
import com.futuretech.support.TestSecurity;

@WebMvcTest(ForgeController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = TestSecurity.JWT_SECRET_PROPERTY)
class ForgeControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CompatibilityService compatibilityService;

    @MockitoBean   // the controller needs it; the /recommend tests are in ForgeRecommendControllerTest
    private RecommendationService recommendationService;

    @MockitoBean
    private BudgetOptimizerService budgetOptimizerService;

    @MockitoBean
    private TradeOffService tradeOffService;

    @MockitoBean
    private RecommendationLimiter limiter;

    @Test
    void guestsCanCheck_withoutAToken() throws Exception {
        when(compatibilityService.check(any())).thenReturn(report());

        mockMvc.perform(post("/api/forge/check").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [{\"productId\": 1, \"quantity\": 1}, {\"productId\": 7, \"quantity\": 1}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.compatible").value(false))
                .andExpect(jsonPath("$.errors[0].rule").value("SOCKET"))
                .andExpect(jsonPath("$.errors[0].severity").value("ERROR"))
                .andExpect(jsonPath("$.errors[0].productIds[1]").value(7))
                .andExpect(jsonPath("$.missingParts[0]").value("RAM"))
                .andExpect(jsonPath("$.estimatedWattage").value(470));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<BuildCheckRequest.Item>> items = ArgumentCaptor.forClass(List.class);
        verify(compatibilityService).check(items.capture());
        assertThat(items.getValue()).extracting(BuildCheckRequest.Item::productId).containsExactly(1L, 7L);
    }

    @Test
    void emptyBuild_isAllowed() throws Exception {
        when(compatibilityService.check(any())).thenReturn(report());

        mockMvc.perform(post("/api/forge/check").contentType(MediaType.APPLICATION_JSON).content("{\"items\": []}"))
                .andExpect(status().isOk());
    }

    @Test
    void missingItems_returns400() throws Exception {
        mockMvc.perform(post("/api/forge/check").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.items").exists());
        verifyNoInteractions(compatibilityService);
    }

    @Test
    void quantityAbove8_returns400() throws Exception {
        mockMvc.perform(post("/api/forge/check").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [{\"productId\": 1, \"quantity\": 9}]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['items[0].quantity']").exists());
        verifyNoInteractions(compatibilityService);
    }

    @Test
    void moreThan30Products_returns400() throws Exception {
        String items = IntStream.rangeClosed(1, 31)
                .mapToObj(i -> "{\"productId\": " + i + ", \"quantity\": 1}")
                .collect(Collectors.joining(","));

        mockMvc.perform(post("/api/forge/check").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [" + items + "]}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(compatibilityService);
    }

    // ---------- /optimize (B8) ----------

    @Test
    void guestsCanOptimize_withoutAToken() throws Exception {
        when(budgetOptimizerService.optimize(any())).thenReturn(new OptimizeResponse(new BigDecimal("1390.00"),
                List.of(new Suggestion(Kind.SAME_PERFORMANCE,
                        new PartInfo(1L, "Old CPU", ProductType.CPU, new BigDecimal("300.00"), 70),
                        new PartInfo(11L, "New CPU", ProductType.CPU, new BigDecimal("250.00"), 70),
                        1, new BigDecimal("50.00"), 0, "The same performance score for $50.00 less.")),
                null));

        mockMvc.perform(post("/api/forge/optimize").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [{\"productId\": 1, \"quantity\": 1}], \"useCase\": \"GAMING\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currentTotal").value(1390.00))
                .andExpect(jsonPath("$.suggestions[0].kind").value("SAME_PERFORMANCE"))
                .andExpect(jsonPath("$.suggestions[0].with.productId").value(11))
                .andExpect(jsonPath("$.suggestions[0].saving").value(50.00));

        ArgumentCaptor<OptimizeRequest> request = ArgumentCaptor.forClass(OptimizeRequest.class);
        verify(budgetOptimizerService).optimize(request.capture());
        assertThat(request.getValue().useCase()).isEqualTo(UseCase.GAMING);
    }

    @Test
    void optimizingABrokenBuild_returns422_withTheProblems() throws Exception {
        when(budgetOptimizerService.optimize(any())).thenThrow(new UnprocessableException(
                "Fix the compatibility errors first, then optimize the build.", List.of("CPU needs AM5.")));

        mockMvc.perform(post("/api/forge/optimize").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [{\"productId\": 1, \"quantity\": 1}]}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.detail").value("Fix the compatibility errors first, then optimize the build."))
                .andExpect(jsonPath("$.problems[0]").value("CPU needs AM5."));
    }

    @Test
    void optimize_unknownUseCase_or_missingItems_returns400() throws Exception {
        mockMvc.perform(post("/api/forge/optimize").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [], \"useCase\": \"MINING\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/forge/optimize").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.items").exists());
        verifyNoInteractions(budgetOptimizerService);
    }

    // ---------- /advise: AI trade-offs for the manual builder ----------

    @Test
    void advise_needsALogin_becauseItIsAnAiRequest() throws Exception {
        mockMvc.perform(post("/api/forge/advise").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [{\"productId\": 1, \"quantity\": 1}]}"))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(tradeOffService);
    }

    @Test
    void advise_loggedIn_getsTheTradeOffs_forTheUserInTheToken() throws Exception {
        when(tradeOffService.advise(eq(5L), any())).thenReturn(new AdviceResponse(new BigDecimal("1390.00"), report(),
                List.of(new TradeOff(TradeOff.Kind.SAVE,
                        new PartInfo(2L, "Board", ProductType.MOTHERBOARD, new BigDecimal("200.00"), 60),
                        new PartInfo(11L, "Cheaper board", ProductType.MOTHERBOARD, new BigDecimal("150.00"), 60),
                        1, new BigDecimal("-50.00"), 0, "Same performance, $50 less.")),
                TradeOff.Source.AI));

        mockMvc.perform(post("/api/forge/advise").with(jwt().jwt(j -> j.subject("5")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [{\"productId\": 2, \"quantity\": 1}], \"useCase\": \"GAMING\", \"budget\": 1500}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tradeOffs[0].kind").value("SAVE"))
                .andExpect(jsonPath("$.tradeOffs[0].priceChange").value(-50.00))
                .andExpect(jsonPath("$.source").value("AI"));

        ArgumentCaptor<OptimizeRequest> request = ArgumentCaptor.forClass(OptimizeRequest.class);
        verify(tradeOffService).advise(eq(5L), request.capture());
        assertThat(request.getValue().budget()).isEqualByComparingTo("1500");
    }

    @Test
    void advise_aNegativeBudget_returns400() throws Exception {
        mockMvc.perform(post("/api/forge/advise").with(jwt().jwt(j -> j.subject("5")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\": [], \"budget\": -5}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(tradeOffService);
    }

    @Test
    void quota_givesTheLoggedInUsersRequestsLeft() throws Exception {
        when(limiter.quota(5L)).thenReturn(new AiQuota(10, 7, 2700L));

        mockMvc.perform(get("/api/forge/quota").with(jwt().jwt(j -> j.subject("5"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.limit").value(10))
                .andExpect(jsonPath("$.remaining").value(7))
                .andExpect(jsonPath("$.resetsInSeconds").value(2700));
    }

    @Test
    void quota_needsALogin() throws Exception {
        mockMvc.perform(get("/api/forge/quota")).andExpect(status().isUnauthorized());
        verifyNoInteractions(limiter);
    }

    @Test
    void otherForgeUrls_stillNeedALogin() throws Exception {
        // only POST /check and /optimize are public; nothing else under /api/forge is
        mockMvc.perform(post("/api/forge/other").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
    }

    private static CompatibilityReport report() {
        return new CompatibilityReport(false, false,
                List.of(Issue.error("SOCKET", "CPU needs AM5, board is LGA1851.", 1L, 7L)),
                List.of(), List.of(ProductType.RAM), 470, new BigDecimal("699.98"));
    }
}

package com.futuretech.controller;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.futuretech.dto.forge.AdviceResponse;
import com.futuretech.dto.forge.AiQuota;
import com.futuretech.dto.forge.BuildCheckRequest;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.OptimizeRequest;
import com.futuretech.dto.forge.OptimizeResponse;
import com.futuretech.dto.forge.RecommendRequest;
import com.futuretech.dto.forge.RecommendationResponse;
import com.futuretech.service.BudgetOptimizerService;
import com.futuretech.service.CompatibilityService;
import com.futuretech.service.RecommendationLimiter;
import com.futuretech.service.RecommendationService;
import com.futuretech.service.TradeOffService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/forge")
public class ForgeController {

    private final CompatibilityService compatibilityService;
    private final RecommendationService recommendationService;
    private final BudgetOptimizerService budgetOptimizerService;
    private final TradeOffService tradeOffService;
    private final RecommendationLimiter limiter;

    public ForgeController(CompatibilityService compatibilityService, RecommendationService recommendationService,
                           BudgetOptimizerService budgetOptimizerService, TradeOffService tradeOffService,
                           RecommendationLimiter limiter) {
        this.compatibilityService = compatibilityService;
        this.recommendationService = recommendationService;
        this.budgetOptimizerService = budgetOptimizerService;
        this.tradeOffService = tradeOffService;
        this.limiter = limiter;
    }

    /** Logged-in users only: their ForgeAI requests left this hour (/recommend and /advise share them). */
    @GetMapping("/quota")
    public AiQuota quota(@AuthenticationPrincipal Jwt jwt) {
        return limiter.quota(Long.valueOf(jwt.getSubject()));
    }

    /** Open to guests (see SecurityConfig): it only calculates, nothing is saved. */
    @PostMapping("/check")
    public CompatibilityReport check(@Valid @RequestBody BuildCheckRequest request) {
        return compatibilityService.check(request.items());
    }

    /** Open to guests like /check: plain Java on our own catalog, no AI cost. */
    @PostMapping("/optimize")
    public OptimizeResponse optimize(@Valid @RequestBody OptimizeRequest request) {
        return budgetOptimizerService.optimize(request);
    }

    /** The manual builder's "ask ForgeAI": logged-in users only, an AI request counted like /recommend. */
    @PostMapping("/advise")
    public AdviceResponse advise(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody OptimizeRequest request) {
        return tradeOffService.advise(Long.valueOf(jwt.getSubject()), request);
    }

    /** Logged-in users only: every call is a paid AI request, limited per user per hour. */
    @PostMapping("/recommend")
    public RecommendationResponse recommend(@AuthenticationPrincipal Jwt jwt,
                                            @Valid @RequestBody RecommendRequest request) {
        return recommendationService.recommend(Long.valueOf(jwt.getSubject()), request);
    }
}

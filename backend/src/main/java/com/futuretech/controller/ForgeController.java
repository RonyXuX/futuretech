package com.futuretech.controller;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.futuretech.dto.forge.BuildCheckRequest;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.dto.forge.RecommendRequest;
import com.futuretech.dto.forge.RecommendationResponse;
import com.futuretech.service.CompatibilityService;
import com.futuretech.service.RecommendationService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/forge")
public class ForgeController {

    private final CompatibilityService compatibilityService;
    private final RecommendationService recommendationService;

    public ForgeController(CompatibilityService compatibilityService, RecommendationService recommendationService) {
        this.compatibilityService = compatibilityService;
        this.recommendationService = recommendationService;
    }

    /** Open to guests (see SecurityConfig): it only calculates, nothing is saved. */
    @PostMapping("/check")
    public CompatibilityReport check(@Valid @RequestBody BuildCheckRequest request) {
        return compatibilityService.check(request.items());
    }

    /** Logged-in users only: every call is a paid AI request, limited per user per hour. */
    @PostMapping("/recommend")
    public RecommendationResponse recommend(@AuthenticationPrincipal Jwt jwt,
                                            @Valid @RequestBody RecommendRequest request) {
        return recommendationService.recommend(Long.valueOf(jwt.getSubject()), request);
    }
}

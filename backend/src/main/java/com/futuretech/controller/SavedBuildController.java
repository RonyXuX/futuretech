package com.futuretech.controller;

import java.net.URI;
import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.futuretech.dto.build.SaveBuildRequest;
import com.futuretech.dto.build.SavedBuildDto;
import com.futuretech.dto.build.SavedBuildSummaryDto;
import com.futuretech.service.SavedBuildService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/builds")
public class SavedBuildController {

    private final SavedBuildService savedBuildService;

    public SavedBuildController(SavedBuildService savedBuildService) {
        this.savedBuildService = savedBuildService;
    }

    @PostMapping
    public ResponseEntity<SavedBuildDto> saveBuild(@AuthenticationPrincipal Jwt jwt,
                                                   @Valid @RequestBody SaveBuildRequest request) {
        SavedBuildDto build = savedBuildService.saveBuild(userId(jwt), request);
        return ResponseEntity.created(URI.create("/api/builds/" + build.id())).body(build);
    }

    @GetMapping
    public List<SavedBuildSummaryDto> myBuilds(@AuthenticationPrincipal Jwt jwt) {
        return savedBuildService.getMyBuilds(userId(jwt));
    }

    @GetMapping("/{id}")
    public SavedBuildDto myBuild(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        return savedBuildService.getMyBuild(userId(jwt), id);
    }

    @PutMapping("/{id}")
    public SavedBuildDto updateBuild(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
                                     @Valid @RequestBody SaveBuildRequest request) {
        return savedBuildService.updateBuild(userId(jwt), id, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteBuild(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        savedBuildService.deleteBuild(userId(jwt), id);
        return ResponseEntity.noContent().build();
    }

    private static Long userId(Jwt jwt) {
        return Long.valueOf(jwt.getSubject());
    }
}

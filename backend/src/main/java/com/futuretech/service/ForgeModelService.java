package com.futuretech.service;

import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.PageResponse;
import com.futuretech.dto.build.ForgeModelDto;
import com.futuretech.dto.build.ForgeModelSummaryDto;
import com.futuretech.dto.build.SavedBuildDto;
import com.futuretech.dto.build.SavedBuildSummaryDto;
import com.futuretech.entity.SavedBuild;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.BuildVisibility;
import com.futuretech.exception.ResourceNotFoundException;
import com.futuretech.repository.SavedBuildRepository;

/**
 * The shop's "ForgeAI Models": builds customers made with ForgeAI and chose to share (decided with the
 * owner). Open to everyone, so it shows the build and never who the owner is beyond the label they chose.
 */
@Service
public class ForgeModelService {

    static final String ANONYMOUS_AUTHOR = "a FutureTech customer";
    // newest shared first; id breaks ties between builds shared in the same instant
    private static final Sort NEWEST_FIRST = Sort.by(Sort.Direction.DESC, "sharedAt", "id");

    private final SavedBuildRepository buildRepository;
    private final SavedBuildService savedBuildService;

    public ForgeModelService(SavedBuildRepository buildRepository, SavedBuildService savedBuildService) {
        this.buildRepository = buildRepository;
        this.savedBuildService = savedBuildService;
    }

    @Transactional(readOnly = true)
    public PageResponse<ForgeModelSummaryDto> listModels(int page, int size) {
        Page<Long> ids = buildRepository.findIdsByVisibilityNot(BuildVisibility.PRIVATE,
                Paging.of(page, size, NEWEST_FIRST));
        Map<Long, SavedBuild> byId = buildRepository.findWithPartsByIdIn(ids.getContent()).stream()
                .collect(Collectors.toMap(SavedBuild::getId, Function.identity()));
        // mapping the page of ids keeps the page's order (the second query doesn't keep it)
        return PageResponse.from(ids, id -> toSummary(byId.get(id)));
    }

    @Transactional(readOnly = true)
    public ForgeModelDto getModel(Long id) {
        SavedBuild build = buildRepository.findByIdAndVisibilityNot(id, BuildVisibility.PRIVATE)
                .orElseThrow(() -> new ResourceNotFoundException("ForgeAI model " + id + " not found"));
        SavedBuildDto detail = savedBuildService.toDto(build);
        return new ForgeModelDto(build.getId(), build.getName(), authorOf(build), build.getUseCase(), detail.items(),
                detail.report(), SavedBuildService.canBeBoughtNow(build), build.getSharedAt());
    }

    private static ForgeModelSummaryDto toSummary(SavedBuild build) {
        SavedBuildSummaryDto summary = SavedBuildService.toSummary(build);
        return new ForgeModelSummaryDto(build.getId(), build.getName(), authorOf(build), build.getUseCase(),
                summary.partCount(), summary.totalPrice(), SavedBuildService.canBeBoughtNow(build),
                build.getSharedAt());
    }

    /** "Sara M." for NAMED, otherwise "a FutureTech customer". Never the full last name or the email. */
    static String authorOf(SavedBuild build) {
        User owner = build.getUser();
        if (build.getVisibility() != BuildVisibility.NAMED || owner.getFirstName() == null) {
            return ANONYMOUS_AUTHOR;
        }
        String lastName = owner.getLastName() == null ? "" : owner.getLastName().trim();
        return lastName.isEmpty() ? owner.getFirstName() : owner.getFirstName() + " " + lastName.charAt(0) + ".";
    }
}

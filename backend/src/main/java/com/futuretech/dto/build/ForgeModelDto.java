package com.futuretech.dto.build;

import java.time.LocalDateTime;
import java.util.List;

import com.futuretech.dto.forge.CompatibilityReport;

/**
 * One shared build with its parts and a fresh compatibility report (the same parts as the owner sees).
 *
 * @param author    see ForgeModelSummaryDto
 * @param available every part is still sold and in stock
 */
public record ForgeModelDto(Long id, String name, String author, String useCase, List<SavedBuildDto.Line> items,
                            CompatibilityReport report, boolean available, LocalDateTime sharedAt) {
}

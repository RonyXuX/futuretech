package com.futuretech.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.futuretech.dto.PageResponse;
import com.futuretech.dto.build.ForgeModelDto;
import com.futuretech.dto.build.ForgeModelSummaryDto;
import com.futuretech.service.ForgeModelService;

/** The shop's "ForgeAI Models": open to guests (see SecurityConfig), read only. */
@RestController
@RequestMapping("/api/models")
public class ForgeModelController {

    private final ForgeModelService forgeModelService;

    public ForgeModelController(ForgeModelService forgeModelService) {
        this.forgeModelService = forgeModelService;
    }

    @GetMapping
    public PageResponse<ForgeModelSummaryDto> listModels(@RequestParam(defaultValue = "0") int page,
                                                         @RequestParam(defaultValue = "12") int size) {
        return forgeModelService.listModels(page, size);
    }

    @GetMapping("/{id}")
    public ForgeModelDto getModel(@PathVariable Long id) {
        return forgeModelService.getModel(id);
    }
}

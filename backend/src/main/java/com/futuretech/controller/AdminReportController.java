package com.futuretech.controller;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.futuretech.dto.admin.SalesReportDto;
import com.futuretech.service.SalesReportService;

/** The sales report (ADMIN only in SecurityConfig: costs and profit are the store's business). */
@RestController
@RequestMapping("/api/admin/reports")
public class AdminReportController {

    private final SalesReportService salesReportService;

    public AdminReportController(SalesReportService salesReportService) {
        this.salesReportService = salesReportService;
    }

    /** from/to: days placed (YYYY-MM-DD, both included); missing = the last 30 days. */
    @GetMapping("/sales")
    public SalesReportDto sales(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return salesReportService.report(from, to);
    }
}

package com.futuretech.controller;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.futuretech.dto.admin.CsvFile;
import com.futuretech.entity.enums.OrderStatus;
import com.futuretech.service.AdminExportService;

/** CSV downloads for the admin (ADMIN only in SecurityConfig: they hold money and customers' contact details). */
@RestController
@RequestMapping("/api/admin/export")
public class AdminExportController {

    private static final MediaType CSV = new MediaType("text", "csv", StandardCharsets.UTF_8);

    private final AdminExportService exportService;

    public AdminExportController(AdminExportService exportService) {
        this.exportService = exportService;
    }

    @GetMapping("/orders.csv")
    public ResponseEntity<byte[]> orders(
            @RequestParam(required = false) OrderStatus status,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return download(exportService.orders(status, search, from, to));
    }

    @GetMapping("/sales.csv")
    public ResponseEntity<byte[]> sales(
            @RequestParam(required = false) OrderStatus status,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return download(exportService.salesLines(status, search, from, to));
    }

    /** The sales report (profit, losses, categories, products, trend, insights) as one CSV sheet. */
    @GetMapping("/sales-report.csv")
    public ResponseEntity<byte[]> salesReport(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return download(exportService.salesReport(from, to));
    }

    @GetMapping("/products.csv")
    public ResponseEntity<byte[]> products(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Boolean active) {
        return download(exportService.products(search, category, active));
    }

    @GetMapping("/customers.csv")
    public ResponseEntity<byte[]> customers(@RequestParam(required = false) String search) {
        return download(exportService.customers(search));
    }

    private static ResponseEntity<byte[]> download(CsvFile file) {
        return ResponseEntity.ok()
                .contentType(CSV)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(file.filename()).build().toString())
                // personal data: no copy kept in a browser or proxy cache
                .cacheControl(CacheControl.noStore())
                .body(file.content());
    }
}

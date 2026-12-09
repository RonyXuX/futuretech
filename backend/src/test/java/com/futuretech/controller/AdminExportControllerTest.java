package com.futuretech.controller;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.futuretech.config.SecurityConfig;
import com.futuretech.dto.admin.CsvFile;
import com.futuretech.entity.enums.OrderStatus;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.service.AdminExportService;
import com.futuretech.support.TestSecurity;

@WebMvcTest(AdminExportController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = TestSecurity.JWT_SECRET_PROPERTY)
class AdminExportControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AdminExportService exportService;

    private static final byte[] CSV = "\uFEFFOrder\r\n41\r\n".getBytes(StandardCharsets.UTF_8);

    @Test
    void asAdmin_downloadsACsvFile_withTheFiltersPassedOn() throws Exception {
        when(exportService.orders(OrderStatus.DELIVERED, "sara", LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-09")))
                .thenReturn(new CsvFile("futuretech-orders-2026-12-09.csv", CSV));

        mockMvc.perform(get("/api/admin/export/orders.csv")
                        .param("status", "DELIVERED").param("search", "sara")
                        .param("from", "2026-12-01").param("to", "2026-12-09")
                        .with(jwt().jwt(j -> j.subject("1")).authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "text/csv;charset=UTF-8"))
                .andExpect(header().string("Content-Disposition",
                        "attachment; filename=\"futuretech-orders-2026-12-09.csv\""))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(content().bytes(CSV));
    }

    @Test
    void staffCantExport() throws Exception {
        for (String path : new String[] {"orders.csv", "sales.csv", "products.csv", "customers.csv", "sales-report.csv"}) {
            mockMvc.perform(get("/api/admin/export/" + path)
                            .with(jwt().jwt(j -> j.subject("8")).authorities(new SimpleGrantedAuthority("ROLE_STAFF"))))
                    .andExpect(status().isForbidden());
        }
        verifyNoInteractions(exportService);
    }

    @Test
    void customersAndGuestsCantExport() throws Exception {
        mockMvc.perform(get("/api/admin/export/customers.csv")
                        .with(jwt().jwt(j -> j.subject("5")).authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"))))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/export/customers.csv")).andExpect(status().isUnauthorized());
        verifyNoInteractions(exportService);
    }

    @Test
    void aBadDateRange_is400OnFrom() throws Exception {
        when(exportService.salesLines(null, null, LocalDate.parse("2026-12-09"), LocalDate.parse("2026-12-01")))
                .thenThrow(new InvalidInputException("from", "The start date must be on or before the end date."));

        mockMvc.perform(get("/api/admin/export/sales.csv").param("from", "2026-12-09").param("to", "2026-12-01")
                        .with(jwt().jwt(j -> j.subject("1")).authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.from").exists());
    }
}

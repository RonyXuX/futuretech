package com.futuretech.controller;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.futuretech.config.SecurityConfig;
import com.futuretech.dto.admin.SalesReportDto;
import com.futuretech.dto.admin.SalesReportDto.Losses;
import com.futuretech.dto.admin.SalesReportDto.Summary;
import com.futuretech.service.SalesReportService;
import com.futuretech.support.TestSecurity;

@WebMvcTest(AdminReportController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = TestSecurity.JWT_SECRET_PROPERTY)
class AdminReportControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private SalesReportService salesReportService;

    @Test
    void asAdmin_returnsTheReportForThePeriod() throws Exception {
        Summary summary = new Summary(2, 5, new BigDecimal("1200.00"), new BigDecimal("10.00"), new BigDecimal("1190.00"),
                new BigDecimal("970.00"), new BigDecimal("220.00"), 18.5, new BigDecimal("595.00"));
        Losses losses = new Losses(new BigDecimal("10.00"), 0, BigDecimal.ZERO, 0, BigDecimal.ZERO, 0, BigDecimal.ZERO);
        when(salesReportService.report(LocalDate.parse("2026-11-10"), LocalDate.parse("2026-12-09"))).thenReturn(
                new SalesReportDto(LocalDate.parse("2026-11-10"), LocalDate.parse("2026-12-09"), LocalDate.parse("2026-10-11"),
                        LocalDate.parse("2026-11-09"), summary, summary, losses, List.of(), List.of(), List.of(), List.of(),
                        BigDecimal.ZERO, "DAY", List.of(), List.of("Sales are unchanged.")));

        mockMvc.perform(get("/api/admin/reports/sales").param("from", "2026-11-10").param("to", "2026-12-09")
                        .with(jwt().jwt(j -> j.subject("1")).authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.current.grossProfit").value(220.00))
                .andExpect(jsonPath("$.current.marginPercent").value(18.5))
                .andExpect(jsonPath("$.insights[0]").value("Sales are unchanged."));
    }

    @Test
    void staffAndCustomers_cantSeeTheReport() throws Exception {
        for (String role : new String[] {"ROLE_STAFF", "ROLE_CUSTOMER"}) {
            mockMvc.perform(get("/api/admin/reports/sales")
                            .with(jwt().jwt(j -> j.subject("8")).authorities(new SimpleGrantedAuthority(role))))
                    .andExpect(status().isForbidden());
        }
        verifyNoInteractions(salesReportService);
    }
}

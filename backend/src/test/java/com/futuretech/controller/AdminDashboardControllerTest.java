package com.futuretech.controller;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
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
import com.futuretech.dto.admin.AdminDashboardDto;
import com.futuretech.dto.admin.AdminDashboardDto.Sales;
import com.futuretech.service.AdminDashboardService;
import com.futuretech.support.TestSecurity;

@WebMvcTest(AdminDashboardController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = TestSecurity.JWT_SECRET_PROPERTY)
class AdminDashboardControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AdminDashboardService adminDashboardService;

    @Test
    void asCustomer_returns403() throws Exception {
        mockMvc.perform(get("/api/admin/dashboard")
                        .with(jwt().jwt(j -> j.subject("5")).authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"))))
                .andExpect(status().isForbidden());
        verifyNoInteractions(adminDashboardService);
    }

    @Test
    void asAdmin_returnsTheDashboard() throws Exception {
        Sales none = new Sales(0, BigDecimal.ZERO);
        when(adminDashboardService.getDashboard(true)).thenReturn(new AdminDashboardDto(2, 5, 4,
                none, none, new Sales(3, new BigDecimal("1500.00")), List.of(), List.of(), List.of()));

        mockMvc.perform(get("/api/admin/dashboard")
                        .with(jwt().jwt(j -> j.subject("1")).authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ordersToShip").value(2))
                .andExpect(jsonPath("$.last30Days.orders").value(3))
                .andExpect(jsonPath("$.last30Days.revenue").value(1500.00));
    }

    @Test
    void asStaff_getsTheDashboardWithoutSales() throws Exception {
        when(adminDashboardService.getDashboard(false)).thenReturn(new AdminDashboardDto(2, 5, 4,
                null, null, null, List.of(), List.of(), List.of()));

        mockMvc.perform(get("/api/admin/dashboard")
                        .with(jwt().jwt(j -> j.subject("8")).authorities(new SimpleGrantedAuthority("ROLE_STAFF"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ordersToShip").value(2))
                .andExpect(jsonPath("$.last30Days").doesNotExist());
    }
}

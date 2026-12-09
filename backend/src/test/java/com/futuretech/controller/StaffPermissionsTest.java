package com.futuretech.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.futuretech.config.SecurityConfig;
import com.futuretech.dto.ProductDetailDto;
import com.futuretech.dto.admin.StaffDto;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.service.AdminCustomerService;
import com.futuretech.service.AdminOrderService;
import com.futuretech.service.AdminProductService;
import com.futuretech.service.StaffService;
import com.futuretech.support.TestSecurity;

/** What a STAFF token may and may not do in the admin API (the rules are in SecurityConfig). */
@WebMvcTest({AdminOrderController.class, AdminProductController.class, AdminCustomerController.class,
        StaffController.class})
@Import(SecurityConfig.class)
@TestPropertySource(properties = TestSecurity.JWT_SECRET_PROPERTY)
class StaffPermissionsTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AdminOrderService adminOrderService;
    @MockitoBean
    private AdminProductService adminProductService;
    @MockitoBean
    private AdminCustomerService adminCustomerService;
    @MockitoBean
    private StaffService staffService;

    // ---------- allowed ----------

    @Test
    void staff_canListOrders_customers_andProducts() throws Exception {
        mockMvc.perform(get("/api/admin/orders").with(staff())).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/customers").with(staff())).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/products").with(staff())).andExpect(status().isOk());
    }

    @Test
    void staff_canShipAnOrder() throws Exception {
        mockMvc.perform(json(patch("/api/admin/orders/5/status"), "{\"status\": \"SHIPPED\"}").with(staff()))
                .andExpect(status().isOk());
    }

    @Test
    void staff_canRestock() throws Exception {
        when(adminProductService.addStock(5L, 10)).thenReturn(new ProductDetailDto(5L, "FT-CPU-005", "Core i5", "Intel", null,
                new BigDecimal("189.99"), true, 47, ProductType.CPU, null, 36, 69, null, true, null, new BigDecimal("170.00")));
        mockMvc.perform(json(post("/api/admin/products/5/stock"), "{\"amount\": 10}").with(staff()))
                .andExpect(status().isOk());
    }

    // ---------- admin only ----------

    @Test
    void staff_cantCancelAnOrder() throws Exception {
        mockMvc.perform(json(patch("/api/admin/orders/5/status"), "{\"status\": \"CANCELLED\"}").with(staff()))
                .andExpect(status().isForbidden());
        verifyNoInteractions(adminOrderService);
    }

    @Test
    void admin_canCancelAnOrder() throws Exception {
        mockMvc.perform(json(patch("/api/admin/orders/5/status"), "{\"status\": \"CANCELLED\"}").with(admin()))
                .andExpect(status().isOk());
    }

    @Test
    void staff_cantCreateEditOrHideProducts() throws Exception {
        mockMvc.perform(json(post("/api/admin/products"), "{}").with(staff())).andExpect(status().isForbidden());
        mockMvc.perform(json(put("/api/admin/products/5"), "{}").with(staff())).andExpect(status().isForbidden());
        mockMvc.perform(json(patch("/api/admin/products/5/active"), "{\"active\": false}").with(staff()))
                .andExpect(status().isForbidden());
        verifyNoInteractions(adminProductService);
    }

    @Test
    void staff_cantChangePoints() throws Exception {
        mockMvc.perform(json(post("/api/admin/customers/3/points"), "{\"amount\": 50}").with(staff()))
                .andExpect(status().isForbidden());
        verifyNoInteractions(adminCustomerService);
    }

    @Test
    void staff_cantSeeOrManageStaffAccounts() throws Exception {
        mockMvc.perform(get("/api/admin/staff").with(staff())).andExpect(status().isForbidden());
        mockMvc.perform(json(post("/api/admin/staff"), "{}").with(staff())).andExpect(status().isForbidden());
        mockMvc.perform(json(patch("/api/admin/staff/8/enabled"), "{\"enabled\": false}").with(staff()))
                .andExpect(status().isForbidden());
        verifyNoInteractions(staffService);
    }

    @Test
    void customers_stillCantUseTheAdminApi() throws Exception {
        mockMvc.perform(get("/api/admin/orders").with(jwt().jwt(j -> j.subject("3"))
                        .authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void admin_createsStaff_201_butAWeakPasswordIs400() throws Exception {
        when(staffService.createStaff(any())).thenReturn(
                new StaffDto(8L, "nour@futuretech.com", "Nour", "Saad", true, LocalDateTime.of(2026, 12, 8, 12, 0)));
        mockMvc.perform(json(post("/api/admin/staff"),
                        "{\"email\": \"nour@futuretech.com\", \"password\": \"Temp1pass!\", \"firstName\": \"Nour\", \"lastName\": \"Saad\"}")
                        .with(admin()))
                .andExpect(status().isCreated());
        mockMvc.perform(json(post("/api/admin/staff"),
                        "{\"email\": \"nour@futuretech.com\", \"password\": \"weak\", \"firstName\": \"Nour\", \"lastName\": \"Saad\"}")
                        .with(admin()))
                .andExpect(status().isBadRequest());
    }

    // ---------- helpers ----------

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, String body) {
        return request.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static RequestPostProcessor staff() {
        return jwt().jwt(j -> j.subject("8")).authorities(new SimpleGrantedAuthority("ROLE_STAFF"));
    }

    private static RequestPostProcessor admin() {
        return jwt().jwt(j -> j.subject("1")).authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }
}

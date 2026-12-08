package com.futuretech.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.futuretech.config.SecurityConfig;
import com.futuretech.dto.order.OrderDto;
import com.futuretech.dto.order.PlaceOrderRequest;
import com.futuretech.entity.enums.OrderStatus;
import com.futuretech.exception.ConflictException;
import com.futuretech.exception.ResourceNotFoundException;
import com.futuretech.service.OrderService;
import com.futuretech.support.TestSecurity;

@WebMvcTest(OrderController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = TestSecurity.JWT_SECRET_PROPERTY)
class OrderControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private OrderService orderService;

    private static final String VALID_ORDER = """
            {"items": [{"productId": 1, "quantity": 2}],
             "shipping": {"fullName": "Lina Haddad", "address": "12 Hamra Street", "city": "Beirut", "phone": "+961 70 000 001"},
             "payment": {"cardNumber": "4242 4242 4242 4242", "expiry": "12/30", "cvc": "123"}}""";

    /** Placing an order needs the CUSTOMER role (SecurityConfig). */
    private static RequestPostProcessor customer() {
        return jwt().jwt(j -> j.subject("5")).authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"));
    }

    @Test
    void placeOrder_asAdmin_returns403AndPlacesNothing() throws Exception {
        mockMvc.perform(post("/api/orders").with(jwt().jwt(j -> j.subject("1")).authorities(new SimpleGrantedAuthority("ROLE_ADMIN")))
                        .contentType(MediaType.APPLICATION_JSON).content(VALID_ORDER))
                .andExpect(status().isForbidden());

        verifyNoInteractions(orderService);
    }

    @Test
    void placeOrder_withoutLogin_returns401() throws Exception {
        mockMvc.perform(post("/api/orders").contentType(MediaType.APPLICATION_JSON).content(VALID_ORDER))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void placeOrder_usesTheUserIdFromTheToken_andReturns201() throws Exception {
        when(orderService.placeOrder(eq(5L), any())).thenReturn(order(77L));

        mockMvc.perform(post("/api/orders").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(VALID_ORDER))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/orders/77"))
                .andExpect(jsonPath("$.totalAmount").value(903.98));
        verify(orderService).placeOrder(eq(5L), any(PlaceOrderRequest.class));
    }

    @Test
    void placeOrder_quantityZero_returns400WithFieldName() throws Exception {
        String body = VALID_ORDER.replace("\"quantity\": 2", "\"quantity\": 0");

        mockMvc.perform(post("/api/orders").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['items[0].quantity']").exists());
    }

    @Test
    void placeOrder_emptyCart_returns400() throws Exception {
        String body = """
                {"items": [], "shipping": {"fullName": "L", "address": "A", "city": "B", "phone": "1"},
                 "payment": {"cardNumber": "4242424242424242", "expiry": "12/30", "cvc": "123"}}""";

        mockMvc.perform(post("/api/orders").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.items").exists());
    }

    @Test
    void placeOrder_cardFailsLuhn_returns400WithoutEchoingTheNumber() throws Exception {
        String body = VALID_ORDER.replace("4242 4242 4242 4242", "4242 4242 4242 4241");

        String response = mockMvc.perform(post("/api/orders").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['payment.cardNumber']").value("is not a valid card number"))
                .andReturn().getResponse().getContentAsString();
        assertThat(response).doesNotContain("4241");
        verifyNoInteractions(orderService);
    }

    @Test
    void placeOrder_expiredCardAndBadCvc_returns400ForEachField() throws Exception {
        String body = VALID_ORDER.replace("\"12/30\"", "\"01/20\"").replace("\"123\"", "\"12\"");

        mockMvc.perform(post("/api/orders").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['payment.expiry']").exists())
                .andExpect(jsonPath("$.errors['payment.cvc']").exists());
    }

    @Test
    void placeOrder_withoutPayment_returns400() throws Exception {
        String body = """
                {"items": [{"productId": 1, "quantity": 2}],
                 "shipping": {"fullName": "Lina Haddad", "address": "12 Hamra Street", "city": "Beirut", "phone": "+961"}}""";

        mockMvc.perform(post("/api/orders").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.payment").exists());
    }

    @Test
    void placeOrder_notEnoughStock_returns409WithEveryProblem() throws Exception {
        when(orderService.placeOrder(eq(5L), any())).thenThrow(new ConflictException(
                "Some items in your cart can't be ordered.", List.of("Logitech G502 X: only 2 left in stock (you asked for 3).")));

        mockMvc.perform(post("/api/orders").with(customer())
                        .contentType(MediaType.APPLICATION_JSON).content(VALID_ORDER))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.problems[0]").value("Logitech G502 X: only 2 left in stock (you asked for 3)."));
    }

    @Test
    void getOrder_notMine_returns404() throws Exception {
        when(orderService.getMyOrder(5L, 9L)).thenThrow(new ResourceNotFoundException("Order 9 not found"));

        mockMvc.perform(get("/api/orders/9").with(jwt().jwt(j -> j.subject("5"))))
                .andExpect(status().isNotFound());
    }

    @Test
    void cancel_shippedOrder_returns409() throws Exception {
        when(orderService.cancelMyOrder(5L, 9L)).thenThrow(new ConflictException("Only orders that have not shipped yet can be cancelled"));

        mockMvc.perform(post("/api/orders/9/cancel").with(jwt().jwt(j -> j.subject("5"))))
                .andExpect(status().isConflict());
    }

    private static OrderDto order(Long id) {
        return new OrderDto(id, OrderStatus.PLACED, new BigDecimal("903.98"), new BigDecimal("903.98"), 0, BigDecimal.ZERO, 903, LocalDateTime.now(),
                new PlaceOrderRequest.Shipping("Lina Haddad", "12 Hamra Street", "Beirut", "+961"), List.of());
    }
}

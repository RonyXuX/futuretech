package com.futuretech.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.futuretech.config.SecurityConfig;
import com.futuretech.dto.build.SavedBuildDto;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.entity.enums.BuildSource;
import com.futuretech.entity.enums.BuildVisibility;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.service.SavedBuildService;
import com.futuretech.support.TestSecurity;

@WebMvcTest(SavedBuildController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = TestSecurity.JWT_SECRET_PROPERTY)
class SavedBuildControllerTest {

    private static final String BUILD_JSON = """
            { "name": "My gaming PC", "useCase": "gaming", "budget": 1500,
              "items": [ { "productId": 1, "quantity": 1 }, { "productId": 77, "quantity": 2 } ] }""";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private SavedBuildService savedBuildService;

    @Test
    void withoutToken_returns401() throws Exception {
        mockMvc.perform(get("/api/builds")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/builds").contentType(MediaType.APPLICATION_JSON).content(BUILD_JSON))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(savedBuildService);
    }

    @Test
    void save_usesTheUserFromTheToken_andReturns201WithLocation() throws Exception {
        when(savedBuildService.saveBuild(eq(5L), any())).thenReturn(dto());

        mockMvc.perform(post("/api/builds").with(customer()).contentType(MediaType.APPLICATION_JSON).content(BUILD_JSON))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/builds/10"))
                .andExpect(jsonPath("$.items[1].available").value(false))
                .andExpect(jsonPath("$.report.compatible").value(true));

        verify(savedBuildService).saveBuild(eq(5L), any());
    }

    @Test
    void save_blankName_returns400() throws Exception {
        mockMvc.perform(post("/api/builds").with(customer()).contentType(MediaType.APPLICATION_JSON)
                        .content(BUILD_JSON.replace("My gaming PC", " ")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.name").exists());
        verifyNoInteractions(savedBuildService);
    }

    @Test
    void save_noParts_returns400() throws Exception {
        mockMvc.perform(post("/api/builds").with(customer()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Empty\", \"items\": []}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.items").exists());
        verifyNoInteractions(savedBuildService);
    }

    @Test
    void save_negativeBudget_returns400() throws Exception {
        mockMvc.perform(post("/api/builds").with(customer()).contentType(MediaType.APPLICATION_JSON)
                        .content(BUILD_JSON.replace("1500", "-1")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.budget").exists());
    }

    @Test
    void list_and_detail_useTheUserFromTheToken() throws Exception {
        when(savedBuildService.getMyBuilds(5L)).thenReturn(List.of());
        when(savedBuildService.getMyBuild(5L, 10L)).thenReturn(dto());

        mockMvc.perform(get("/api/builds").with(customer())).andExpect(status().isOk());
        mockMvc.perform(get("/api/builds/10").with(customer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("My gaming PC"));
    }

    @Test
    void update_returnsTheBuild() throws Exception {
        when(savedBuildService.updateBuild(eq(5L), eq(10L), any())).thenReturn(dto());

        mockMvc.perform(put("/api/builds/10").with(customer()).contentType(MediaType.APPLICATION_JSON).content(BUILD_JSON))
                .andExpect(status().isOk());
    }

    @Test
    void delete_returns204() throws Exception {
        mockMvc.perform(delete("/api/builds/10").with(customer())).andExpect(status().isNoContent());
        verify(savedBuildService).deleteBuild(5L, 10L);
    }

    private static RequestPostProcessor customer() {
        return jwt().jwt(j -> j.subject("5")).authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"));
    }

    private static SavedBuildDto dto() {
        CompatibilityReport report = new CompatibilityReport(true, false, List.of(), List.of(),
                List.of(ProductType.MOTHERBOARD), 165, new BigDecimal("504.97"));
        return new SavedBuildDto(10L, "My gaming PC", BuildSource.MANUAL, BuildVisibility.PRIVATE, "gaming",
                new BigDecimal("1500"),
                LocalDateTime.of(2026, 11, 24, 10, 0),
                List.of(new SavedBuildDto.Line(1L, "FT-CPU-001", "AMD Ryzen 5 9600X", ProductType.CPU, 1,
                                new BigDecimal("204.99"), new BigDecimal("204.99"), true),
                        new SavedBuildDto.Line(31L, "FT-GPU-001", "Old GPU", ProductType.GPU, 1,
                                new BigDecimal("499.99"), new BigDecimal("499.99"), false)),
                report);
    }
}

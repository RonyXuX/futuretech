package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.futuretech.entity.Product;
import com.futuretech.entity.enums.CoolerType;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.entity.spec.CoolerSpec;
import com.futuretech.entity.spec.CpuSpec;
import com.futuretech.entity.spec.GpuSpec;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.spec.*;
import com.futuretech.service.CatalogPrompt.Catalog;

@ExtendWith(MockitoExtension.class)
class CatalogPromptTest {

    @Mock private ProductRepository productRepository;
    @Mock private CpuSpecRepository cpuSpecs;
    @Mock private MotherboardSpecRepository motherboardSpecs;
    @Mock private RamSpecRepository ramSpecs;
    @Mock private GpuSpecRepository gpuSpecs;
    @Mock private StorageSpecRepository storageSpecs;
    @Mock private PsuSpecRepository psuSpecs;
    @Mock private CaseSpecRepository caseSpecs;
    @Mock private CoolerSpecRepository coolerSpecs;

    @InjectMocks
    private CatalogPrompt catalogPrompt;

    private Catalog catalog;

    @BeforeEach
    void setUp() {
        when(productRepository.findAll()).thenReturn(List.of(
                product(31, ProductType.GPU, "RTX 5070", true, 4),
                product(1, ProductType.CPU, "Ryzen 5 9600X", true, 3),
                product(2, ProductType.CPU, "Hidden CPU", false, 3),
                product(3, ProductType.CPU, "Sold-out CPU", true, 0),
                product(140, ProductType.LAPTOP, "Some laptop", true, 5),
                product(134, ProductType.COOLER, "Phantom Spirit", true, 7)));
        when(cpuSpecs.findAll()).thenReturn(List.of(cpu(1), cpu(2), cpu(3)));
        when(gpuSpecs.findAll()).thenReturn(List.of(gpu(31)));
        when(coolerSpecs.findAll()).thenReturn(List.of(cooler(134)));

        catalog = catalogPrompt.build();
    }

    @Test
    void onlyPcPartsThatAreSoldAndInStock_areOffered() {
        assertThat(catalog.products()).containsOnlyKeys(1L, 31L, 134L);
        assertThat(catalog.text())
                .contains("id=1 ", "id=31 ", "id=134 ")
                .doesNotContain("Hidden CPU", "Sold-out CPU", "Some laptop");
    }

    @Test
    void eachLine_hasPricePerformanceAndTheSpecsTheRulesCheck() {
        assertThat(catalog.text())
                .contains("id=1 | Ryzen 5 9600X | $204.99 | performance 62 | socket AM5, 6 cores/12 threads, 65 W, "
                        + "integrated graphics yes")
                .contains("12 GB VRAM, 300 mm long, 250 W")
                .contains("air, 154 mm tall, sockets AM4/AM5/LGA1851");   // sockets sorted: stable text
    }

    @Test
    void sectionsFollowTheTypeOrder_soTheTextIsStableForTheCache() {
        String text = catalog.text();
        assertThat(text.indexOf("## CPU")).isLessThan(text.indexOf("## GPU"));
        assertThat(text.indexOf("## GPU")).isLessThan(text.indexOf("## COOLER"));
    }

    private static Product product(long id, ProductType type, String name, boolean active, int stock) {
        Product p = new Product();
        p.setId(id);
        p.setName(name);
        p.setProductType(type);
        p.setPrice(new BigDecimal("204.99"));
        p.setPerformanceScore(62);
        p.setActive(active);
        p.setStockQuantity(stock);
        return p;
    }

    private static CpuSpec cpu(long id) {
        CpuSpec s = new CpuSpec();
        s.setProductId(id);
        s.setSocket("AM5");
        s.setCores(6);
        s.setThreads(12);
        s.setTdpWatts(65);
        s.setIntegratedGraphics(true);
        return s;
    }

    private static GpuSpec gpu(long id) {
        GpuSpec s = new GpuSpec();
        s.setProductId(id);
        s.setVramGb(12);
        s.setLengthMm(300);
        s.setTdpWatts(250);
        return s;
    }

    private static CoolerSpec cooler(long id) {
        CoolerSpec s = new CoolerSpec();
        s.setProductId(id);
        s.setCoolerType(CoolerType.AIR);
        s.setHeightMm(154);
        s.setSupportedSockets(Set.of("LGA1851", "AM5", "AM4"));
        return s;
    }
}

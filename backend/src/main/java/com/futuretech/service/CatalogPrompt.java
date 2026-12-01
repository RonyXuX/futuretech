package com.futuretech.service;

import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.entity.Product;
import com.futuretech.entity.enums.CoolerType;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.entity.spec.CaseSpec;
import com.futuretech.entity.spec.CoolerSpec;
import com.futuretech.entity.spec.CpuSpec;
import com.futuretech.entity.spec.GpuSpec;
import com.futuretech.entity.spec.MotherboardSpec;
import com.futuretech.entity.spec.PsuSpec;
import com.futuretech.entity.spec.RamSpec;
import com.futuretech.entity.spec.StorageSpec;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.spec.*;

/**
 * Turns the catalog into the compact text the AI chooses from: one line per part with exactly the
 * specs the compatibility rules use. Only PC parts that are sold and in stock, so every suggestion
 * can actually be bought. Sorted by type and id, so the text only changes when the catalog does
 * (that keeps the prompt cache warm).
 */
@Component
public class CatalogPrompt {

    private static final Set<ProductType> PC_PARTS = EnumSet.of(
            ProductType.CPU, ProductType.MOTHERBOARD, ProductType.RAM, ProductType.GPU,
            ProductType.STORAGE, ProductType.PSU, ProductType.CASE, ProductType.COOLER);

    /** The text for the prompt, and the products in it, so the AI's choices can be checked against it. */
    public record Catalog(String text, Map<Long, Product> products) {
    }

    private final ProductRepository productRepository;
    private final CpuSpecRepository cpuSpecs;
    private final MotherboardSpecRepository motherboardSpecs;
    private final RamSpecRepository ramSpecs;
    private final GpuSpecRepository gpuSpecs;
    private final StorageSpecRepository storageSpecs;
    private final PsuSpecRepository psuSpecs;
    private final CaseSpecRepository caseSpecs;
    private final CoolerSpecRepository coolerSpecs;

    public CatalogPrompt(ProductRepository productRepository, CpuSpecRepository cpuSpecs,
                         MotherboardSpecRepository motherboardSpecs, RamSpecRepository ramSpecs,
                         GpuSpecRepository gpuSpecs, StorageSpecRepository storageSpecs, PsuSpecRepository psuSpecs,
                         CaseSpecRepository caseSpecs, CoolerSpecRepository coolerSpecs) {
        this.productRepository = productRepository;
        this.cpuSpecs = cpuSpecs;
        this.motherboardSpecs = motherboardSpecs;
        this.ramSpecs = ramSpecs;
        this.gpuSpecs = gpuSpecs;
        this.storageSpecs = storageSpecs;
        this.psuSpecs = psuSpecs;
        this.caseSpecs = caseSpecs;
        this.coolerSpecs = coolerSpecs;
    }

    @Transactional(readOnly = true)
    public Catalog build() {
        List<Product> parts = productRepository.findAll().stream()
                .filter(p -> PC_PARTS.contains(p.getProductType()))
                .filter(p -> Boolean.TRUE.equals(p.getActive()) && p.getStockQuantity() > 0)
                .sorted(Comparator.comparing(Product::getProductType).thenComparing(Product::getId))
                .toList();

        // one query per spec table instead of one per product
        Map<Long, CpuSpec> cpus = byId(cpuSpecs);
        Map<Long, MotherboardSpec> boards = byId(motherboardSpecs);
        Map<Long, RamSpec> rams = byId(ramSpecs);
        Map<Long, GpuSpec> gpus = byId(gpuSpecs);
        Map<Long, StorageSpec> drives = byId(storageSpecs);
        Map<Long, PsuSpec> psus = byId(psuSpecs);
        Map<Long, CaseSpec> cases = byId(caseSpecs);
        Map<Long, CoolerSpec> coolers = byId(coolerSpecs);

        StringBuilder text = new StringBuilder();
        ProductType section = null;
        for (Product p : parts) {
            if (p.getProductType() != section) {
                section = p.getProductType();
                text.append("\n## ").append(section).append('\n');
            }
            String specs = switch (section) {
                case CPU -> cpu(cpus.get(p.getId()));
                case MOTHERBOARD -> board(boards.get(p.getId()));
                case RAM -> ram(rams.get(p.getId()));
                case GPU -> gpu(gpus.get(p.getId()));
                case STORAGE -> storage(drives.get(p.getId()));
                case PSU -> psu(psus.get(p.getId()));
                case CASE -> pcCase(cases.get(p.getId()));
                case COOLER -> cooler(coolers.get(p.getId()));
                default -> "";
            };
            text.append("id=").append(p.getId())
                    .append(" | ").append(p.getName())
                    .append(" | $").append(p.getPrice().toPlainString())
                    .append(" | performance ").append(p.getPerformanceScore() == null ? "-" : p.getPerformanceScore())
                    .append(" | ").append(specs)
                    .append('\n');
        }
        return new Catalog(text.toString().strip(),
                parts.stream().collect(Collectors.toMap(Product::getId, Function.identity())));
    }

    private static <S> Map<Long, S> byId(JpaRepository<S, Long> repository) {
        return repository.findAll().stream().collect(Collectors.toMap(CatalogPrompt::productIdOf, Function.identity()));
    }

    // the spec entities share no common interface, so the product id (their primary key) is read per type
    private static Long productIdOf(Object spec) {
        return switch (spec) {
            case CpuSpec s -> s.getProductId();
            case MotherboardSpec s -> s.getProductId();
            case RamSpec s -> s.getProductId();
            case GpuSpec s -> s.getProductId();
            case StorageSpec s -> s.getProductId();
            case PsuSpec s -> s.getProductId();
            case CaseSpec s -> s.getProductId();
            case CoolerSpec s -> s.getProductId();
            default -> throw new IllegalArgumentException("Not a PC part spec: " + spec.getClass());
        };
    }

    private static String cpu(CpuSpec s) {
        return "socket " + s.getSocket() + ", " + s.getCores() + " cores/" + s.getThreads() + " threads, "
                + s.getTdpWatts() + " W, integrated graphics " + (Boolean.TRUE.equals(s.getIntegratedGraphics()) ? "yes" : "no");
    }

    private static String board(MotherboardSpec s) {
        return "socket " + s.getSocket() + ", " + s.getFormFactor() + ", " + s.getRamType() + ", "
                + s.getRamSlots() + " RAM slots, max " + s.getMaxRamGb() + " GB, " + s.getM2Slots() + " M.2 slots";
    }

    private static String ram(RamSpec s) {
        return s.getRamType() + ", " + s.getCapacityGb() + " GB kit of " + s.getModules() + " sticks, "
                + s.getSpeedMhz() + " MHz";
    }

    private static String gpu(GpuSpec s) {
        return s.getVramGb() + " GB VRAM, " + s.getLengthMm() + " mm long, " + s.getTdpWatts() + " W";
    }

    private static String storage(StorageSpec s) {
        return s.getStorageType() + ", " + s.getCapacityGb() + " GB";
    }

    private static String psu(PsuSpec s) {
        return s.getWattage() + " W, " + s.getFormFactor() + ", " + s.getEfficiencyRating();
    }

    private static String pcCase(CaseSpec s) {
        return "boards up to " + s.getMaxMotherboardFormFactor() + ", GPU up to " + s.getMaxGpuLengthMm()
                + " mm, air cooler up to " + s.getMaxCoolerHeightMm() + " mm, PSU " + s.getMaxPsuFormFactor()
                + ", radiator up to " + s.getMaxRadiatorMm() + " mm";
    }

    private static String cooler(CoolerSpec s) {
        String size = s.getCoolerType() == CoolerType.AIR
                ? "air, " + s.getHeightMm() + " mm tall"
                : "liquid, " + s.getRadiatorMm() + " mm radiator";
        return size + ", sockets " + s.getSupportedSockets().stream().sorted().collect(Collectors.joining("/"));
    }
}

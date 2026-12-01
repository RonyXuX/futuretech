package com.futuretech.forge.ai;

import java.util.Set;

import com.futuretech.entity.enums.ProductType;

/**
 * What the PC is for. The guidance text goes into the prompt, so the AI knows what matters for each use.
 * The key parts are the ones the budget optimizer never downgrades for this use (it may still find
 * a cheaper part with the same performance).
 */
public enum UseCase {
    GAMING("Gaming: the GPU matters most, then a fast CPU. 16-32 GB RAM.",
            Set.of(ProductType.GPU)),
    EDITING("Video and photo editing: many CPU cores, 32 GB RAM or more, a capable GPU, plenty of fast storage.",
            Set.of(ProductType.CPU, ProductType.RAM)),
    STREAMING("Gaming plus live streaming: a strong GPU and a CPU with many cores. 32 GB RAM.",
            Set.of(ProductType.CPU, ProductType.GPU)),
    PROGRAMMING("Programming: a fast multi-core CPU, 32 GB RAM, a fast NVMe SSD. A big GPU is not needed.",
            Set.of(ProductType.CPU)),
    OFFICE("Office and study: quiet and cheap. A CPU with integrated graphics, no graphics card, 16 GB RAM.",
            Set.of()),
    GENERAL("Everyday use: a balanced build with good value for money.",
            Set.of());

    private final String guidance;
    private final Set<ProductType> keyParts;

    UseCase(String guidance, Set<ProductType> keyParts) {
        this.guidance = guidance;
        this.keyParts = keyParts;
    }

    public String guidance() {
        return guidance;
    }

    public Set<ProductType> keyParts() {
        return keyParts;
    }
}

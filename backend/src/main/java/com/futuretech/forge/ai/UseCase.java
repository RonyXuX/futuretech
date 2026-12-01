package com.futuretech.forge.ai;

/** What the PC is for. The guidance text goes into the prompt, so the AI knows what matters for each use. */
public enum UseCase {
    GAMING("Gaming: the GPU matters most, then a fast CPU. 16-32 GB RAM."),
    EDITING("Video and photo editing: many CPU cores, 32 GB RAM or more, a capable GPU, plenty of fast storage."),
    STREAMING("Gaming plus live streaming: a strong GPU and a CPU with many cores. 32 GB RAM."),
    PROGRAMMING("Programming: a fast multi-core CPU, 32 GB RAM, a fast NVMe SSD. A big GPU is not needed."),
    OFFICE("Office and study: quiet and cheap. A CPU with integrated graphics, no graphics card, 16 GB RAM."),
    GENERAL("Everyday use: a balanced build with good value for money.");

    private final String guidance;

    UseCase(String guidance) {
        this.guidance = guidance;
    }

    public String guidance() {
        return guidance;
    }
}

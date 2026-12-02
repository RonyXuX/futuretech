package com.futuretech.entity.enums;

/** Who can see a saved build. Shared builds appear in the shop as "ForgeAI Models" (V8). */
public enum BuildVisibility {
    /** Only its owner (the default). */
    PRIVATE,
    /** In the shop, as "a FutureTech customer". */
    ANONYMOUS,
    /** In the shop, under the owner's first name and last initial (never the email). */
    NAMED;

    public boolean isShared() {
        return this != PRIVATE;
    }
}

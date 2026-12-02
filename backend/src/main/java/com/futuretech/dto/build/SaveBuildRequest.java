package com.futuretech.dto.build;

import java.math.BigDecimal;
import java.util.List;

// imported by its own name: Java doesn't allow annotations in front of "BuildCheckRequest.Item"
import com.futuretech.dto.forge.BuildCheckRequest.Item;
import com.futuretech.entity.enums.BuildSource;
import com.futuretech.entity.enums.BuildVisibility;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Used for both save and update (an update replaces the name and every part).
 * Items use the same format and limits as POST /api/forge/check. Sizes match the columns in V4.
 */
public record SaveBuildRequest(
        @NotBlank @Size(max = 100)
        String name,
        @Size(max = 50)
        String useCase,
        @DecimalMin("0.00") @Digits(integer = 8, fraction = 2)
        BigDecimal budget,
        @NotEmpty @Size(max = 30, message = "can have at most 30 different products")
        List<@Valid @NotNull Item> items,
        // AI when the customer saves a ForgeAI suggestion; missing means MANUAL. Only a label, so trusting
        // the client is fine: the parts are checked the same way either way. Ignored on update.
        BuildSource source,
        // share it in the shop ("ForgeAI Models"): only compatible, complete builds may. Missing: PRIVATE on
        // save, unchanged on update
        BuildVisibility visibility) {
}

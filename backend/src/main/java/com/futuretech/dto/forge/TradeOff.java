package com.futuretech.dto.forge;

import java.math.BigDecimal;

import com.futuretech.dto.forge.OptimizeResponse.PartInfo;

/**
 * One worthwhile swap for a build, already checked against the rules and the limits (TradeOffService).
 *
 * @param priceChange negative for SAVE (money saved), positive for UPGRADE (extra cost); counts the quantity
 * @param scoreChange the new part's performance score minus the old one's
 * @param reason      one sentence for the customer
 */
public record TradeOff(Kind kind, PartInfo replace, PartInfo with, int quantity, BigDecimal priceChange,
                       int scoreChange, String reason) {

    public enum Kind {
        /** Cheaper with almost the same performance. */
        SAVE,
        /** A bit more money for clearly more performance. */
        UPGRADE
    }

    /**
     * Who found the trade-offs: the AI; the AI with empty places filled by the plain-Java optimizer;
     * or only the optimizer (the AI was down or none of its swaps passed the checks).
     */
    public enum Source {
        AI, AI_AND_RULES, RULES
    }
}

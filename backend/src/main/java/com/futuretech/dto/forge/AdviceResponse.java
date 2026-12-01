package com.futuretech.dto.forge;

import java.math.BigDecimal;
import java.util.List;

/**
 * ForgeAI's advice for a build from the manual builder.
 *
 * @param report    the build's own compatibility report (it was compatible, otherwise there is a 422)
 * @param tradeOffs SAVE swaps first, then UPGRADE swaps; each one already checked
 * @param source    AI, or RULES when the plain-Java optimizer answered because the AI couldn't
 */
public record AdviceResponse(BigDecimal currentTotal, CompatibilityReport report, List<TradeOff> tradeOffs,
                             TradeOff.Source source) {
}

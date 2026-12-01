package com.futuretech.forge.ai;

import com.futuretech.exception.ForgeAiException;

/**
 * Something that suggests builds, and trade-offs for a build, from a catalog. GeminiBuildAdvisor and
 * ClaudeBuildAdvisor are the real ones; tests use fakes, so the logic around the AI (validation, retry,
 * fallback) is tested without API calls.
 */
public interface BuildAdvisor {

    /**
     * @param catalog  the parts the AI may choose from (CatalogPrompt)
     * @param request  what the customer wants: budget, use case, preferences
     * @param feedback null on the first try; on the retry, the previous answer and what was wrong with it
     * @throws ForgeAiException (unavailable) on any failure: no API key, timeout, API error, refusal, bad output
     */
    AiRecommendation suggest(String catalog, String request, String feedback);

    /**
     * SAVE and UPGRADE swaps for one build. Default: unavailable, so a fake that only suggests builds
     * still works; the caller then falls back to the plain-Java optimizer.
     *
     * @param request the build, its budget and use case, and the rules for a worthwhile swap
     * @throws ForgeAiException (unavailable) on any failure
     */
    default AiTradeOffs suggestTradeOffs(String catalog, String request) {
        throw ForgeAiException.unavailable(new UnsupportedOperationException("no trade-off advice"));
    }
}

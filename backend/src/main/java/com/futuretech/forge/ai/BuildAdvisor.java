package com.futuretech.forge.ai;

import com.futuretech.exception.ForgeAiException;

/**
 * Something that suggests builds from a catalog. ClaudeBuildAdvisor is the real one; tests use a fake,
 * so the logic around the AI (validation, retry, fallback) is tested without paying for API calls.
 */
public interface BuildAdvisor {

    /**
     * @param catalog  the parts the AI may choose from (CatalogPrompt)
     * @param request  what the customer wants: budget, use case, preferences
     * @param feedback null on the first try; on the retry, the previous answer and what was wrong with it
     * @throws ForgeAiException (unavailable) on any failure: no API key, timeout, API error, refusal, bad output
     */
    AiRecommendation suggest(String catalog, String request, String feedback);
}

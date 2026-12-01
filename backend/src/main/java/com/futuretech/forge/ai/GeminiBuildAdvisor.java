package com.futuretech.forge.ai;

import java.util.List;
import java.util.Map;

import com.futuretech.config.ForgeAiProperties;
import com.futuretech.exception.ForgeAiException;
import com.google.genai.Client;
import com.google.genai.errors.ApiException;
import com.google.genai.errors.GenAiIOException;
import com.google.genai.types.Content;
import com.google.genai.types.FinishReason;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.HttpOptions;
import com.google.genai.types.Part;
import com.google.genai.types.Schema;
import com.google.genai.types.Type;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Talks to Google's Gemini API (official Google GenAI Java SDK). The default provider: it has a free tier.
 *
 * - Structured output: responseSchema describes the same shape as AiRecommendation, and the API forces
 *   the reply to match it, so the answer is always JSON of that shape.
 * - Free tier: Google may use the prompts to improve its products, so we send no personal data:
 *   only the catalog, the budget, the use case and the customer's preference text.
 * - Any failure (no key, timeout, quota 429, safety block, cut-off answer, bad JSON) becomes
 *   ForgeAiException.unavailable, which the customer sees as a clear 503.
 */
public class GeminiBuildAdvisor implements BuildAdvisor, AutoCloseable {

    static final String DEFAULT_MODEL = "gemini-3.5-flash-lite";

    /** The AiRecommendation records as a Gemini schema. GeminiBuildAdvisorTest checks the two stay the same. */
    static final Schema RESPONSE_SCHEMA = object(Map.of(
            "builds", array(object(Map.of(
                    "name", text("Short name, e.g. \"Balanced 1440p gaming PC\""),
                    "summary", text("2-3 sentences for the customer: why these parts fit their use and budget"),
                    "parts", array(object(Map.of(
                            "productId", whole("The id of a product from the catalog"),
                            "quantity", whole("How many: 1 for everything except RAM kits or drives")),
                            List.of("productId", "quantity")),
                            "Every part of the PC. Only product ids from the catalog.")),
                    List.of("name", "summary", "parts")),
                    "1 to 3 different builds, for example a budget, a balanced and a performance option")),
            List.of("builds"));

    private final String model;
    private final JsonMapper jsonMapper;
    private final Client client;   // null without an API key: the rest of the app keeps working

    /** Created by ForgeAiConfig when FORGE_AI_PROVIDER=gemini (the default). */
    public GeminiBuildAdvisor(ForgeAiProperties props, JsonMapper jsonMapper) {
        this.model = props.modelOr(DEFAULT_MODEL);
        this.jsonMapper = jsonMapper;
        this.client = ForgeAiProperties.isBlank(props.geminiApiKey()) ? null
                : Client.builder()
                        .apiKey(props.geminiApiKey())
                        .httpOptions(HttpOptions.builder().timeout((int) props.timeout().toMillis()).build())
                        .build();
    }

    @Override
    public AiRecommendation suggest(String catalog, String request, String feedback) {
        if (client == null) {
            throw ForgeAiException.unavailable(new IllegalStateException("GEMINI_API_KEY is not set"));
        }
        GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(
                        Part.fromText(AdvisorPrompt.INSTRUCTIONS),
                        Part.fromText(AdvisorPrompt.catalogBlock(catalog))))
                .responseMimeType("application/json")
                .responseSchema(RESPONSE_SCHEMA)
                .maxOutputTokens(16000)
                .build();

        try {
            GenerateContentResponse response = client.models.generateContent(
                    model, AdvisorPrompt.userMessage(request, feedback), config);
            // anything but STOP (SAFETY, MAX_TOKENS, ...) means there is no complete answer to use
            FinishReason reason = response.finishReason();
            if (reason == null || reason.knownEnum() != FinishReason.Known.STOP) {
                throw ForgeAiException.unavailable(new IllegalStateException("Gemini stopped: " + reason));
            }
            String text = response.text();
            if (text == null || text.isBlank()) {
                throw ForgeAiException.unavailable(new IllegalStateException("Gemini sent no text"));
            }
            return jsonMapper.readValue(text, AiRecommendation.class);
        } catch (ApiException | GenAiIOException | JacksonException e) {
            // ApiException covers every HTTP error (quota 429, 4xx, 5xx); GenAiIOException network and timeouts
            throw ForgeAiException.unavailable(e);
        }
    }

    /** Spring calls this on shutdown (the bean has a close method), which frees the HTTP client. */
    @Override
    public void close() {
        if (client != null) {
            client.close();
        }
    }

    private static Schema object(Map<String, Schema> properties, List<String> required) {
        return Schema.builder().type(Type.Known.OBJECT).properties(properties).required(required)
                .propertyOrdering(required).build();
    }

    private static Schema array(Schema items, String description) {
        return Schema.builder().type(Type.Known.ARRAY).items(items).description(description).build();
    }

    private static Schema text(String description) {
        return Schema.builder().type(Type.Known.STRING).description(description).build();
    }

    private static Schema whole(String description) {
        return Schema.builder().type(Type.Known.INTEGER).description(description).build();
    }
}

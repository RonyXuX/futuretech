package com.futuretech.forge.ai;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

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
import com.google.genai.types.ThinkingConfig;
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
 * - Busy (503), out of quota (429) or slower than the timeout: asked once more with the smaller BUSY_FALLBACK_MODEL,
 *   which gets its own, longer timeout (fallback-timeout): it is the last try before the customer sees an error.
 *   For the next MAIN_MODEL_REST, calls then go straight to the fallback instead of waiting for the main model to fail again.
 * - Any other failure (no key, timeout, safety block, cut-off answer, bad JSON) becomes
 *   ForgeAiException.unavailable, which the customer sees as a clear 503.
 */
public class GeminiBuildAdvisor implements BuildAdvisor, AutoCloseable {

    /** The smarter model: better at arithmetic, so more of its trade-offs pass the checks. */
    static final String DEFAULT_MODEL = "gemini-3.8-flash";
    /** Asked once instead when the main model is busy, so a crowded free tier doesn't fail the request. */
    static final String BUSY_FALLBACK_MODEL = "gemini-3.5-flash-lite";
    /**
     * After the main model was busy or too slow, calls go straight to the fallback for this long (live
     * 2026-12-08: an overloaded main model cost 7-25 s per call just to fail, and one request makes up to 3 calls).
     */
    static final Duration MAIN_MODEL_REST = Duration.ofMinutes(5);
    /**
     * Max tokens the model may spend thinking before it answers. Unlimited, the main model took 60-120 s
     * per request with our big catalog prompt (live 2026-12-02); this keeps it to seconds.
     */
    static final int THINKING_BUDGET = 1024;
    private static final Logger log = LoggerFactory.getLogger(GeminiBuildAdvisor.class);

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
                    "The build(s) asked for in the request")),
            List.of("builds"));

    /** The AiTradeOffs records as a Gemini schema (also checked by GeminiBuildAdvisorTest). */
    static final Schema TRADE_OFF_SCHEMA = object(Map.of(
            "tradeOffs", array(object(Map.of(
                    "kind", oneOf(List.of("SAVE", "UPGRADE"),
                            "SAVE: cheaper with almost the same performance. UPGRADE: a bit more money for clearly more performance"),
                    "replaceProductId", whole("The id of the product in the build to replace"),
                    "withProductId", whole("The id of the catalog product to use instead; must be the same type"),
                    "reason", text("One sentence for the customer: what changes and why it is worth it")),
                    List.of("kind", "replaceProductId", "withProductId", "reason")),
                    "Up to 3 SAVE and up to 3 UPGRADE swaps; fewer is fine, only ones worth it")),
            List.of("tradeOffs"));

    private final String model;
    private final String fallbackModel;   // null when the main model already is the fallback
    private final long timeoutMillis;
    private final long fallbackTimeoutMillis;
    private final JsonMapper jsonMapper;
    private final Client client;   // null without an API key: the rest of the app keeps working
    private final Clock clock;
    /** Until when the main model is skipped; shared by all requests (volatile: read by many request threads). */
    private volatile Instant mainRestsUntil = Instant.MIN;

    /** Created by ForgeAiConfig when FORGE_AI_PROVIDER=gemini (the default). */
    public GeminiBuildAdvisor(ForgeAiProperties props, JsonMapper jsonMapper) {
        this(props, jsonMapper, Clock.systemUTC());
    }

    /** Tests pass a fixed clock to check the rest period. */
    GeminiBuildAdvisor(ForgeAiProperties props, JsonMapper jsonMapper, Clock clock) {
        this.clock = clock;
        this.model = props.modelOr(DEFAULT_MODEL);
        this.fallbackModel = BUSY_FALLBACK_MODEL.equals(model) ? null : BUSY_FALLBACK_MODEL;
        this.jsonMapper = jsonMapper;
        this.timeoutMillis = props.timeout().toMillis();
        this.fallbackTimeoutMillis = props.fallbackTimeout() == null ? timeoutMillis : props.fallbackTimeout().toMillis();
        this.client = ForgeAiProperties.isBlank(props.geminiApiKey()) ? null
                : Client.builder()
                        .apiKey(props.geminiApiKey())
                        // the SDK limit must not cut the fallback short; each call's real limit is enforced in ask()
                        .httpOptions(HttpOptions.builder().timeout((int) Math.max(timeoutMillis, fallbackTimeoutMillis)).build())
                        .build();
    }

    @Override
    public AiRecommendation suggest(String catalog, String request, String feedback) {
        return generate(catalog, AdvisorPrompt.userMessage(request, feedback), RESPONSE_SCHEMA, AiRecommendation.class);
    }

    @Override
    public AiTradeOffs suggestTradeOffs(String catalog, String request) {
        return generate(catalog, request, TRADE_OFF_SCHEMA, AiTradeOffs.class);
    }

    /** One structured-output call: the reply must match the schema and is parsed into the record type. */
    private <T> T generate(String catalog, String userMessage, Schema schema, Class<T> type) {
        if (client == null) {
            throw ForgeAiException.unavailable(new IllegalStateException("GEMINI_API_KEY is not set"));
        }
        GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(
                        Part.fromText(AdvisorPrompt.INSTRUCTIONS),
                        Part.fromText(AdvisorPrompt.catalogBlock(catalog))))
                .responseMimeType("application/json")
                .responseSchema(schema)
                .maxOutputTokens(16000)
                .thinkingConfig(ThinkingConfig.builder().thinkingBudget(THINKING_BUDGET).build())
                .build();

        if (!mainIsResting()) {
            try {
                return ask(model, timeoutMillis, userMessage, config, type);
            } catch (ApiException e) {
                // live 2026-12-01: the main model answered 503 "high demand" for a while on the free tier
                if (fallbackModel == null || !isBusy(e)) {
                    throw ForgeAiException.unavailable(e);
                }
                restMain(model + " is busy (" + e.code() + ")");
            } catch (TimeoutException e) {
                if (fallbackModel == null) {
                    throw ForgeAiException.unavailable(e);
                }
                restMain(model + " took longer than " + timeoutMillis + " ms");
            } catch (GenAiIOException | JacksonException e) {
                // GenAiIOException: network; JacksonException: a reply that doesn't parse
                throw ForgeAiException.unavailable(e);
            }
        }
        try {
            return ask(fallbackModel, fallbackTimeoutMillis, userMessage, config, type);
        } catch (ApiException | GenAiIOException | JacksonException | TimeoutException again) {
            throw ForgeAiException.unavailable(again);
        }
    }

    /**
     * One call, waited for at most limitMillis. The SDK's own timeout didn't stop a call that hung for
     * over 3 minutes (live 2026-12-02), so the wait is limited here, on the async call.
     */
    private <T> T ask(String modelName, long limitMillis, String userMessage, GenerateContentConfig config, Class<T> type)
            throws TimeoutException {
        long started = System.nanoTime();
        CompletableFuture<GenerateContentResponse> call =
                client.async.models.generateContent(modelName, userMessage, config);
        GenerateContentResponse response;
        try {
            response = call.get(limitMillis, TimeUnit.MILLISECONDS);
            log.info("Gemini {} answered in {} ms", modelName, (System.nanoTime() - started) / 1_000_000);
        } catch (TimeoutException e) {
            call.cancel(true);
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw ForgeAiException.unavailable(e);
        } catch (ExecutionException e) {
            // the real error (ApiException, GenAiIOException, ...) is wrapped by the future
            if (e.getCause() instanceof RuntimeException cause) {
                throw cause;
            }
            throw ForgeAiException.unavailable(e);
        }
        // anything but STOP (SAFETY, MAX_TOKENS, ...) means there is no complete answer to use
        FinishReason reason = response.finishReason();
        if (reason == null || reason.knownEnum() != FinishReason.Known.STOP) {
            throw ForgeAiException.unavailable(new IllegalStateException("Gemini stopped: " + reason));
        }
        String text = response.text();
        if (text == null || text.isBlank()) {
            throw ForgeAiException.unavailable(new IllegalStateException("Gemini sent no text"));
        }
        return jsonMapper.readValue(text, type);
    }

    /** True while the main model is skipped (never when there is no other model to ask). */
    boolean mainIsResting() {
        return fallbackModel != null && clock.instant().isBefore(mainRestsUntil);
    }

    /** Skips the main model for MAIN_MODEL_REST; after that it is tried again. */
    void restMain(String why) {
        mainRestsUntil = clock.instant().plus(MAIN_MODEL_REST);
        log.info("Gemini model {}; using {} for the next {} min", why, fallbackModel, MAIN_MODEL_REST.toMinutes());
    }

    /** 503 = the model is overloaded, 429 = its quota is used up; the smaller model has its own capacity and quota. */
    static boolean isBusy(ApiException e) {
        return e.code() == 503 || e.code() == 429;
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

    private static Schema oneOf(List<String> values, String description) {
        return Schema.builder().type(Type.Known.STRING).format("enum").enum_(values).description(description).build();
    }

    private static Schema whole(String description) {
        return Schema.builder().type(Type.Known.INTEGER).description(description).build();
    }
}

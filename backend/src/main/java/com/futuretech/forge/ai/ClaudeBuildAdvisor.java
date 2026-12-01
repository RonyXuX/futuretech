package com.futuretech.forge.ai;

import java.util.List;


import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.errors.AnthropicException;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaCacheControlEphemeral;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.BetaTextBlockParam;
import com.anthropic.models.beta.messages.MessageCreateParams;
import com.anthropic.models.beta.messages.StructuredMessage;
import com.anthropic.models.beta.messages.StructuredMessageCreateParams;
import com.anthropic.models.beta.messages.StructuredOutputConfig;
import com.anthropic.models.beta.messages.StructuredTextBlock;
import com.futuretech.config.ForgeAiProperties;
import com.futuretech.exception.ForgeAiException;

/**
 * The only class that talks to the Claude API (official Anthropic Java SDK).
 *
 * - Structured outputs: the reply is forced to match AiRecommendation, so it is always valid JSON of that shape.
 * - The catalog is a separate system block with cache_control: it is the same for every customer, so repeat
 *   requests read it from the prompt cache (cheaper and faster) instead of paying for it again.
 * - Server-side refusal fallback: if the model declines a request, the API retries it on a fallback model.
 * - Any failure becomes ForgeAiException.unavailable, which the customer sees as a clear 503.
 */
public class ClaudeBuildAdvisor implements BuildAdvisor {

    static final String DEFAULT_MODEL = "claude-opus-5-5";

    private final String model;
    private final AnthropicClient client;   // null without an API key: the rest of the app keeps working

    /** Created by ForgeAiConfig when FORGE_AI_PROVIDER=claude. */
    public ClaudeBuildAdvisor(ForgeAiProperties props) {
        this.model = props.modelOr(DEFAULT_MODEL);
        this.client = ForgeAiProperties.isBlank(props.anthropicApiKey()) ? null
                : AnthropicOkHttpClient.builder()
                        .apiKey(props.anthropicApiKey())
                        .timeout(props.timeout())
                        .maxRetries(props.maxRetries())
                        .build();
    }

    @Override
    public AiRecommendation suggest(String catalog, String request, String feedback) {
        return generate(catalog, AdvisorPrompt.userMessage(request, feedback), AiRecommendation.class);
    }

    @Override
    public AiTradeOffs suggestTradeOffs(String catalog, String request) {
        return generate(catalog, request, AiTradeOffs.class);
    }

    /** One structured-output call: the SDK turns the record type into the schema and parses the reply into it. */
    private <T> T generate(String catalog, String userMessage, Class<T> type) {
        if (client == null) {
            throw ForgeAiException.unavailable(new IllegalStateException("ANTHROPIC_API_KEY is not set"));
        }
        StructuredMessageCreateParams<T> params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(16000L)
                // medium is the default effort on this model; set explicitly so a model switch can't change it silently
                .outputConfig(StructuredOutputConfig.<T>builder()
                        .format(type)
                        .effort(BetaOutputConfig.Effort.MEDIUM)
                        .build())
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .fallbacksDefault()
                .systemOfBetaTextBlockParams(List.of(
                        BetaTextBlockParam.builder().text(AdvisorPrompt.INSTRUCTIONS).build(),
                        BetaTextBlockParam.builder()
                                .text(AdvisorPrompt.catalogBlock(catalog))
                                .cacheControl(BetaCacheControlEphemeral.builder().build())
                                .build()))
                .addUserMessage(userMessage)
                .build();

        try {
            StructuredMessage<T> response = client.beta().messages().create(params);
            BetaStopReason stop = response.stopReason().orElse(null);
            // a refusal or a cut-off answer has no usable JSON; the customer gets the normal fallback
            if (BetaStopReason.REFUSAL.equals(stop) || BetaStopReason.MAX_TOKENS.equals(stop)) {
                throw ForgeAiException.unavailable(new IllegalStateException("Claude stopped early: " + stop));
            }
            return response.content().stream()
                    .flatMap(block -> block.text().stream())
                    .map(StructuredTextBlock::text)   // parses the JSON into the record type
                    .findFirst()
                    .orElseThrow(() -> ForgeAiException.unavailable(new IllegalStateException("No text in the reply")));
        } catch (AnthropicException e) {
            // every SDK error (timeout, network, 4xx/5xx after its own retries, unparseable JSON) ends up the same
            // for the customer: the SDK has already retried what can be retried
            throw ForgeAiException.unavailable(e);
        }
    }
}

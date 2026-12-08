package com.futuretech.forge.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.lang.reflect.RecordComponent;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import com.futuretech.config.ForgeAiProperties;
import com.futuretech.exception.ForgeAiException;
import com.futuretech.support.MutableClock;
import com.google.genai.errors.ApiException;
import com.google.genai.types.Schema;

import tools.jackson.databind.json.JsonMapper;

/** No real API calls here; the real call is checked by hand with a key. */
class GeminiBuildAdvisorTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Test
    void withoutAnApiKey_theAppStillStarts_andTheAdvisorAnswers503() {
        try (GeminiBuildAdvisor advisor = new GeminiBuildAdvisor(
                new ForgeAiProperties("gemini", "", "", "", Duration.ofSeconds(60), Duration.ofSeconds(60), 1, 10), jsonMapper)) {

            assertThatThrownBy(() -> advisor.suggest("catalog", "request", null))
                    .isInstanceOfSatisfying(ForgeAiException.class, e -> {
                        assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                        assertThat(e.getMessage()).contains("manual builder");
                        assertThat(e.getCause()).hasMessageContaining("GEMINI_API_KEY");
                    });
        }
    }

    /** If someone adds a field to the records but not to the schema (or the other way round), this fails. */
    @Test
    void schema_hasExactlyTheFieldsOfTheRecords_allRequired() {
        Schema root = GeminiBuildAdvisor.RESPONSE_SCHEMA;
        assertSameFields(root, AiRecommendation.class);

        Schema build = root.properties().orElseThrow().get("builds").items().orElseThrow();
        assertSameFields(build, AiRecommendation.AiBuild.class);

        Schema part = build.properties().orElseThrow().get("parts").items().orElseThrow();
        assertSameFields(part, AiRecommendation.AiPart.class);
    }

    @Test
    void tradeOffSchema_hasExactlyTheFieldsOfTheRecords_andOnlyTheTwoKinds() {
        Schema root = GeminiBuildAdvisor.TRADE_OFF_SCHEMA;
        assertSameFields(root, AiTradeOffs.class);

        Schema tradeOff = root.properties().orElseThrow().get("tradeOffs").items().orElseThrow();
        assertSameFields(tradeOff, AiTradeOffs.AiTradeOff.class);
        assertThat(tradeOff.properties().orElseThrow().get("kind").enum_().orElseThrow())
                .containsExactly(Arrays.stream(AiTradeOffs.Kind.values()).map(Enum::name).toArray(String[]::new));
    }

    @Test
    void aTradeOffReply_parsesIntoTheRecords() {
        String reply = """
                {"tradeOffs": [{"kind": "UPGRADE", "replaceProductId": 33, "withProductId": 34,
                                "reason": "12 more points for $100."}]}""";

        AiTradeOffs parsed = jsonMapper.readValue(reply, AiTradeOffs.class);

        assertThat(parsed.tradeOffs()).singleElement().satisfies(t -> {
            assertThat(t.kind()).isEqualTo(AiTradeOffs.Kind.UPGRADE);
            assertThat(t.replaceProductId()).isEqualTo(33L);
            assertThat(t.withProductId()).isEqualTo(34L);
        });
    }

    @Test
    void withoutAnApiKey_tradeOffsAre503Too_soTheCallerFallsBack() {
        try (GeminiBuildAdvisor advisor = new GeminiBuildAdvisor(
                new ForgeAiProperties("gemini", "", "", "", Duration.ofSeconds(60), Duration.ofSeconds(60), 1, 10), jsonMapper)) {

            assertThatThrownBy(() -> advisor.suggestTradeOffs("catalog", "request"))
                    .isInstanceOfSatisfying(ForgeAiException.class,
                            e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        }
    }

    @Test
    void aReplyInThatShape_parsesIntoTheRecords() {
        String reply = """
                {"builds": [{"name": "Balanced", "summary": "Good value.",
                             "parts": [{"productId": 1, "quantity": 1}, {"productId": 77, "quantity": 2}]}]}""";

        AiRecommendation parsed = jsonMapper.readValue(reply, AiRecommendation.class);

        assertThat(parsed.builds()).singleElement().satisfies(b -> {
            assertThat(b.name()).isEqualTo("Balanced");
            assertThat(b.parts()).extracting(AiRecommendation.AiPart::productId).containsExactly(1L, 77L);
            assertThat(b.parts().get(1).quantity()).isEqualTo(2);
        });
    }

    @Test
    void emptyModelSetting_usesTheDefaultModel() {
        ForgeAiProperties props = new ForgeAiProperties("gemini", " ", "", "", Duration.ofSeconds(60), Duration.ofSeconds(60), 1, 10);
        assertThat(props.modelOr(GeminiBuildAdvisor.DEFAULT_MODEL)).isEqualTo("gemini-3.8-flash");
        assertThat(new ForgeAiProperties("gemini", "gemini-3.5-flash-lite", "", "", Duration.ofSeconds(60), Duration.ofSeconds(60), 1, 10)
                .modelOr(GeminiBuildAdvisor.DEFAULT_MODEL)).isEqualTo("gemini-3.5-flash-lite");
    }

    @Test
    void busyOrOutOfQuota_triesTheSmallerModel_otherErrorsDoNot() {
        assertThat(GeminiBuildAdvisor.isBusy(new ApiException(503, "UNAVAILABLE", "high demand"))).isTrue();
        assertThat(GeminiBuildAdvisor.isBusy(new ApiException(429, "RESOURCE_EXHAUSTED", "quota"))).isTrue();
        // a bad key or a bad request would fail on the smaller model too
        assertThat(GeminiBuildAdvisor.isBusy(new ApiException(400, "INVALID_ARGUMENT", "bad request"))).isFalse();
        assertThat(GeminiBuildAdvisor.isBusy(new ApiException(403, "PERMISSION_DENIED", "bad key"))).isFalse();
        assertThat(GeminiBuildAdvisor.BUSY_FALLBACK_MODEL).isNotEqualTo(GeminiBuildAdvisor.DEFAULT_MODEL);
    }

    @Test
    void afterTheMainModelFailsBusy_itIsSkippedFor5Minutes_thenTriedAgain() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-08T12:00:00Z"));
        try (GeminiBuildAdvisor advisor = new GeminiBuildAdvisor(props(""), jsonMapper, clock)) {
            assertThat(advisor.mainIsResting()).isFalse();

            advisor.restMain("test");
            clock.advance(Duration.ofMinutes(4));
            assertThat(advisor.mainIsResting()).isTrue();

            clock.advance(Duration.ofMinutes(1));
            assertThat(advisor.mainIsResting()).isFalse();
        }
    }

    @Test
    void whenTheMainModelIsTheLiteModel_thereIsNothingElseToAsk_soItNeverRests() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-08T12:00:00Z"));
        try (GeminiBuildAdvisor advisor = new GeminiBuildAdvisor(props(GeminiBuildAdvisor.BUSY_FALLBACK_MODEL), jsonMapper, clock)) {
            advisor.restMain("test");
            assertThat(advisor.mainIsResting()).isFalse();
        }
    }

    private static ForgeAiProperties props(String model) {
        return new ForgeAiProperties("gemini", model, "", "", Duration.ofSeconds(25), Duration.ofSeconds(35), 1, 10);
    }

    private static void assertSameFields(Schema schema, Class<? extends Record> recordType) {
        List<String> fields = Arrays.stream(recordType.getRecordComponents()).map(RecordComponent::getName).toList();
        assertThat(schema.properties().orElseThrow().keySet()).containsExactlyInAnyOrderElementsOf(fields);
        assertThat(schema.required().orElseThrow()).containsExactlyInAnyOrderElementsOf(fields);
    }
}

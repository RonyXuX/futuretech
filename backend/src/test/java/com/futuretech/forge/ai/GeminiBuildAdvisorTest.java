package com.futuretech.forge.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.lang.reflect.RecordComponent;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import com.futuretech.config.ForgeAiProperties;
import com.futuretech.exception.ForgeAiException;
import com.google.genai.types.Schema;

import tools.jackson.databind.json.JsonMapper;

/** No real API calls here; the real call is checked by hand with a key. */
class GeminiBuildAdvisorTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Test
    void withoutAnApiKey_theAppStillStarts_andTheAdvisorAnswers503() {
        try (GeminiBuildAdvisor advisor = new GeminiBuildAdvisor(
                new ForgeAiProperties("gemini", "", "", "", Duration.ofSeconds(60), 1, 10), jsonMapper)) {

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
        ForgeAiProperties props = new ForgeAiProperties("gemini", " ", "", "", Duration.ofSeconds(60), 1, 10);
        assertThat(props.modelOr(GeminiBuildAdvisor.DEFAULT_MODEL)).isEqualTo("gemini-3.8-flash");
        assertThat(new ForgeAiProperties("gemini", "gemini-3.5-flash-lite", "", "", Duration.ofSeconds(60), 1, 10)
                .modelOr(GeminiBuildAdvisor.DEFAULT_MODEL)).isEqualTo("gemini-3.5-flash-lite");
    }

    private static void assertSameFields(Schema schema, Class<? extends Record> recordType) {
        List<String> fields = Arrays.stream(recordType.getRecordComponents()).map(RecordComponent::getName).toList();
        assertThat(schema.properties().orElseThrow().keySet()).containsExactlyInAnyOrderElementsOf(fields);
        assertThat(schema.required().orElseThrow()).containsExactlyInAnyOrderElementsOf(fields);
    }
}

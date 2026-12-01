package com.futuretech.forge.ai;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class AdvisorPromptTest {

    @Test
    void instructions_stateTheRulesTheAnswerIsCheckedAgainst() {
        // if a rule changes in the engine, the prompt must say so too; this keeps the two in sight
        assertThat(AdvisorPrompt.INSTRUCTIONS)
                .contains("ONLY products from the catalog", "socket", "DDR4/DDR5", "MINI_ITX < MICRO_ATX < ATX",
                        "radiator", "SFX", "1.3 x (CPU W + GPU W + 100)", "budget");
    }

    @Test
    void userMessage_addsTheFeedbackOnlyOnTheRetry() {
        assertThat(AdvisorPrompt.userMessage("Budget: $1500", null)).isEqualTo("Budget: $1500");
        assertThat(AdvisorPrompt.userMessage("Budget: $1500", "Fix: missing RAM"))
                .isEqualTo("Budget: $1500\n\nFix: missing RAM");
    }
}

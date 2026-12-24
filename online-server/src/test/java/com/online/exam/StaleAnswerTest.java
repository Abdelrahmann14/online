package com.online.exam;

import com.online.exam.entity.Choice;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class StaleAnswerTest {

    private static Choice choice() {
        Choice c = new Choice();
        c.setQuestionId(UUID.randomUUID());
        c.setText("x");
        return c;
    }

    @Test
    void choiceIdsNoLongerOnTheQuestionAreDropped() {
        Choice a = choice();
        Choice b = choice();
        UUID stale = UUID.randomUUID(); // deleted by an edit while the page was open

        assertThat(ExamAttemptService.validChoiceIds(java.util.Set.of(a.getId(), b.getId()), Arrays.asList(stale, b.getId(), null, b.getId(), a.getId())))
                .containsExactly(b.getId(), a.getId());
    }

    @Test
    void nothingValidMeansAnEmptyAnswer() {
        assertThat(ExamAttemptService.validChoiceIds(java.util.Set.of(choice().getId()), List.of(UUID.randomUUID()))).isEmpty();
        assertThat(ExamAttemptService.validChoiceIds(java.util.Set.of(choice().getId()), null)).isEmpty();
        assertThat(ExamAttemptService.validChoiceIds(List.of(), List.of(UUID.randomUUID()))).isEmpty();
    }
}

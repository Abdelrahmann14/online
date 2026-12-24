package com.online.exam;

import com.online.exam.ExamBuilderService.ChoiceMerge;
import com.online.exam.dto.ExamDtos.ChoiceInput;
import com.online.exam.entity.Choice;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class ChoiceMergeTest {

    private static final UUID QUESTION = UUID.randomUUID();

    private static Choice choice(String text, boolean correct, int order) {
        Choice c = new Choice();
        c.setQuestionId(QUESTION);
        c.setText(text);
        c.setCorrect(correct);
        c.setSortOrder(order);
        return c;
    }

    @Test
    void editKeepsIdsOfChoicesItStillHas() {
        Choice a = choice("أ", true, 0);
        Choice b = choice("ب", false, 1);
        Choice c = choice("ج", false, 2);

        // b moves first and becomes correct, a is reworded, c is dropped, one row is new.
        ChoiceMerge m = ExamBuilderService.mergeChoices(QUESTION, List.of(a, b, c), List.of(
                new ChoiceInput(b.getId(), "ب", true),
                new ChoiceInput(a.getId(), "أ معدّل", false),
                new ChoiceInput(null, "د", false)));

        assertThat(m.kept()).containsExactly(b, a);
        assertThat(b.getSortOrder()).isZero();
        assertThat(b.isCorrect()).isTrue();
        assertThat(a.getText()).isEqualTo("أ معدّل");
        assertThat(a.isCorrect()).isFalse();
        assertThat(a.getSortOrder()).isEqualTo(1);

        assertThat(m.added()).hasSize(1);
        Choice d = m.added().get(0);
        assertThat(d.getId()).isNotIn(a.getId(), b.getId(), c.getId());
        assertThat(d.getQuestionId()).isEqualTo(QUESTION);
        assertThat(d.getText()).isEqualTo("د");
        assertThat(d.getSortOrder()).isEqualTo(2);

        assertThat(m.removed()).containsExactly(c);
    }

    @Test
    void foreignOrRepeatedIdsBecomeNewChoices() {
        Choice a = choice("أ", true, 0);
        UUID foreign = UUID.randomUUID(); // e.g. a choice of another question

        ChoiceMerge m = ExamBuilderService.mergeChoices(QUESTION, List.of(a), List.of(
                new ChoiceInput(a.getId(), "أ", true),
                new ChoiceInput(a.getId(), "نسخة", false),
                new ChoiceInput(foreign, "غريب", false)));

        assertThat(m.kept()).containsExactly(a);
        assertThat(m.added()).extracting(Choice::getText).containsExactly("نسخة", "غريب");
        assertThat(m.added()).extracting(Choice::getId).doesNotContain(a.getId(), foreign);
        assertThat(m.removed()).isEmpty();
    }

    @Test
    void newQuestionAddsEveryRowInOrder() {
        ChoiceMerge m = ExamBuilderService.mergeChoices(QUESTION, List.of(), List.of(
                new ChoiceInput(UUID.randomUUID(), "أ", false),
                new ChoiceInput(null, "ب", true)));

        assertThat(m.kept()).isEmpty();
        assertThat(m.removed()).isEmpty();
        assertThat(m.added()).extracting(Choice::getText).containsExactly("أ", "ب");
        assertThat(m.added()).extracting(Choice::getSortOrder).containsExactly(0, 1);
        assertThat(m.added()).extracting(Choice::isCorrect).containsExactly(false, true);
    }
}

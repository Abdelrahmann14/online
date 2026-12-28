package com.online.exam;

import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import com.online.exam.dto.ExamDtos.ChoiceInput;
import com.online.exam.dto.ExamDtos.QuestionRequest;
import com.online.exam.entity.Question;
import com.online.exam.repository.ChoiceRepository;
import com.online.exam.repository.QuestionRepository;
import com.online.exam.repository.QuizAttemptRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.Query;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Two people on one question, the last question of a published exam, and pictures attempts still show. */
class QuestionEditTest {

    private static final Instant PICTURE_AT = Instant.ofEpochMilli(1_700_000_000_000L);

    private final QuestionRepository questions = mock(QuestionRepository.class);
    private final ChoiceRepository choices = mock(ChoiceRepository.class);
    private final LectureItemRepository items = mock(LectureItemRepository.class);
    private final QuizAttemptRepository attempts = mock(QuizAttemptRepository.class);
    private final EntityManager em = mock(EntityManager.class);
    private final ExamBuilderService service =
            new ExamBuilderService(questions, choices, items, attempts, mock(ImageSanitizer.class));

    private final LectureItem item = new LectureItem();
    private final Question q = question("سؤال");
    private final UUID student = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(service, "em", em);
        item.setType("exam");
        item.setPublishedAt(Instant.now());
        q.setExamItemId(item.getId());
        ReflectionTestUtils.setField(q, "version", 4L);
        when(items.findById(item.getId())).thenReturn(Optional.of(item));
        when(questions.findById(q.getId())).thenReturn(Optional.of(q));
        when(questions.existsById(q.getId())).thenReturn(true);
        when(questions.findExamItemId(q.getId())).thenReturn(Optional.of(item.getId()));
        when(questions.findByExamItemIdOrderBySortOrderAsc(item.getId())).thenReturn(List.of(q));
        when(em.find(Question.class, q.getId(), LockModeType.PESSIMISTIC_WRITE)).thenReturn(q);
        Query sql = mock(Query.class);
        when(em.createNativeQuery(anyString())).thenReturn(sql);
        when(sql.setParameter(anyString(), any())).thenReturn(sql);
        when(sql.getSingleResult()).thenReturn(new byte[] {1});
    }

    private static QuestionRequest edit(String text, Long version) {
        return new QuestionRequest(text, 1, List.of(new ChoiceInput(null, " أ ", true), new ChoiceInput(null, "ب", false)), version);
    }

    @Test
    void anEditThatStartedFromAnOlderVersionIsRefused() {
        assertThatThrownBy(() -> service.update(q.getId(), edit("متأخر", 3L)))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("من مكان آخر");
        assertThat(q.getText()).isEqualTo("سؤال");

        service.update(q.getId(), edit("جديد", 4L));
        assertThat(q.getText()).isEqualTo("جديد");
        // Even an edit of the choices alone moves the version.
        verify(em).lock(q, LockModeType.PESSIMISTIC_FORCE_INCREMENT);

        service.update(q.getId(), edit("بلا رقم", null)); // a page opened before the upgrade
        assertThat(q.getText()).isEqualTo("بلا رقم");
    }

    @Test
    void theLastQuestionStudentsCanBeAskedStaysWhileTheExamIsPublished() {
        Question waitingForPicture = question("");
        when(questions.findByExamItemIdOrderBySortOrderAsc(item.getId())).thenReturn(List.of(q, waitingForPicture));
        assertThatThrownBy(() -> service.delete(q.getId())).isInstanceOf(BusinessRuleException.class);
        verify(questions, never()).delete(any());

        item.setPublishedAt(null);
        service.delete(q.getId());
        verify(questions).delete(q);
    }

    @Test
    void theLastQuestionOfAPublishedExamCannotBeEmptied() {
        assertThatThrownBy(() -> service.update(q.getId(), edit(" ", 4L)))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("آخر سؤال");
        assertThat(q.getText()).isEqualTo("سؤال");

        q.setImageUpdatedAt(PICTURE_AT); // its picture came first
        service.update(q.getId(), edit(" ", 4L));
        assertThat(q.getText()).isEmpty();
    }

    @Test
    void aPictureForAnOlderVersionIsRefused() {
        assertThatThrownBy(() -> service.setImage(q.getId(), null, 3L))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("من مكان آخر");
        verify(questions, never()).setImage(any(), any(), any(), any());
        service.setImage(q.getId(), null, 4L);
        verify(questions).setImage(any(), any(), any(), any());
    }

    @Test
    void aPictureStudentsMayHaveIsPutAsideBeforeItGoes() {
        q.setImageUpdatedAt(PICTURE_AT);
        service.removeImage(q.getId());
        verify(questions).keepOldImage(q.getId(), PICTURE_AT.toEpochMilli());
        verify(questions).clearImage(q.getId());
    }

    @Test
    void aDraftNobodyStartedKeepsNoOldPictures() {
        item.setPublishedAt(null);
        q.setImageUpdatedAt(PICTURE_AT);
        service.delete(q.getId());
        verify(questions, never()).keepOldImage(any(), anyLong());

        when(attempts.existsByExamItemId(item.getId())).thenReturn(true);
        service.delete(q.getId());
        verify(questions).keepOldImage(q.getId(), PICTURE_AT.toEpochMilli());
    }

    @Test
    void thePictureOfAQuestionWithoutTextCannotBeRemoved() {
        q.setText(" ");
        q.setImageUpdatedAt(PICTURE_AT);
        assertThatThrownBy(() -> service.removeImage(q.getId()))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("بلا نص");
        verify(questions, never()).clearImage(any());
    }

    @Test
    void anAttemptGetsThePictureItStartedWithEvenAfterTheQuestionIsGone() {
        when(questions.findById(q.getId())).thenReturn(Optional.empty());
        QuestionRepository.OldImage old = mock(QuestionRepository.OldImage.class);
        when(old.getExamItemId()).thenReturn(item.getId());
        when(old.getImage()).thenReturn(new byte[] {7});
        when(questions.findOldImage(q.getId(), 5L)).thenReturn(Optional.of(old));

        assertThatThrownBy(() -> service.image(q.getId(), 5L, student, false)) // never took this exam
                .isInstanceOf(ResourceNotFoundException.class);
        when(attempts.countByUserIdAndExamItemId(student, item.getId())).thenReturn(1L);
        assertThat(service.image(q.getId(), 5L, student, false).bytes()).containsExactly(7);
        assertThat(service.image(q.getId(), 5L, null, true).bytes()).containsExactly(7);
    }

    @Test
    void aStudentSeesAPictureOnlyOnceTheyStartedTheExam() {
        q.setImageUpdatedAt(PICTURE_AT);
        assertThatThrownBy(() -> service.image(q.getId(), null, student, false))
                .isInstanceOf(ResourceNotFoundException.class);
        when(attempts.countByUserIdAndExamItemId(student, item.getId())).thenReturn(1L);
        assertThat(service.image(q.getId(), PICTURE_AT.toEpochMilli(), student, false).bytes()).containsExactly(1);
        verify(em, never()).createNativeQuery(contains("question_image_old"));
    }

    private static Question question(String text) {
        Question q = new Question();
        q.setText(text);
        return q;
    }
}

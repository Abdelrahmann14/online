package com.online.exam;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.catalog.item.Exam;
import com.online.catalog.item.ExamRepository;
import com.online.catalog.item.ItemSequence;
import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.enrollment.EnrollmentRepository;
import com.online.exam.dto.ExamDtos.AttemptResult;
import com.online.exam.dto.ExamDtos.AttemptReview;
import com.online.exam.dto.ExamDtos.AttemptStart;
import com.online.exam.entity.Choice;
import com.online.exam.entity.Question;
import com.online.exam.entity.QuizAnswer;
import com.online.exam.entity.QuizAttempt;
import com.online.exam.repository.ChoiceRepository;
import com.online.exam.repository.QuestionRepository;
import com.online.exam.repository.QuizAnswerRepository;
import com.online.exam.repository.QuizAttemptRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * B: a teacher's edits (choices, correct answers, points, deleted questions,
 * pass mark, duration) never reach an attempt that already started; the next
 * attempt sees them.
 */
class SnapshotIsolationTest {

    private static final String DEVICE = "phone";

    private final LectureItemRepository items = mock(LectureItemRepository.class);
    private final ExamRepository exams = mock(ExamRepository.class);
    private final QuestionRepository questions = mock(QuestionRepository.class);
    private final ChoiceRepository choices = mock(ChoiceRepository.class);
    private final QuizAttemptRepository attempts = mock(QuizAttemptRepository.class);
    private final QuizAnswerRepository answers = mock(QuizAnswerRepository.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final ItemSequence sequence = mock(ItemSequence.class);
    private final LectureRepository lectures = mock(LectureRepository.class);
    private final EntityManager em = mock(EntityManager.class);

    private final UUID user = UUID.randomUUID();
    private final LectureItem item = new LectureItem();
    private final Exam exam = new Exam();
    private final Question q1 = question("1 + 1", 2);
    private final Question q2 = question("2 + 2", 3);
    private final Choice q1Right = choice(q1, "2", true);
    private final Choice q1Wrong = choice(q1, "3", false);
    private final Choice q2Right = choice(q2, "4", true);
    private final Choice q2Wrong = choice(q2, "5", false);
    private final List<QuizAttempt> history = new ArrayList<>();
    private final List<QuizAnswer> saved = new ArrayList<>();
    private ExamAttemptService service;

    @BeforeEach
    void setUp() throws Exception {
        item.setLectureId(UUID.randomUUID());
        item.setType("exam");
        item.setPublishedAt(Instant.now());
        exam.setLectureItemId(item.getId());
        exam.setName("امتحان");
        exam.setDurationMinutes(10);
        exam.setPassPercentage(50);

        when(items.findById(item.getId())).thenReturn(java.util.Optional.of(item));
        when(exams.findById(item.getId())).thenReturn(java.util.Optional.of(exam));
        when(enrollments.existsByUserIdAndLectureIdAndStatus(eq(user), eq(item.getLectureId()), anyString())).thenReturn(true);
        when(attempts.findByUserIdAndExamItemIdOrderByAttemptNoDesc(user, item.getId())).thenReturn(history);
        when(questions.findByExamItemIdOrderBySortOrderAsc(item.getId())).thenReturn(List.of(q1, q2));
        when(choices.findByQuestionIdInOrderBySortOrderAsc(anyList()))
                .thenReturn(List.of(q1Right, q1Wrong, q2Right, q2Wrong));
        when(attempts.holdDevice(any(), any(), org.mockito.ArgumentMatchers.anyInt())).thenReturn(1);
        when(attempts.save(any(QuizAttempt.class))).thenAnswer(inv -> inv.getArgument(0));
        when(answers.findByAttemptId(any())).thenAnswer(inv -> saved.stream()
                .filter(a -> a.getAttemptId().equals(inv.getArgument(0))).toList());
        when(answers.deleteForQuestion(any(), any())).thenAnswer(inv -> {
            saved.removeIf(a -> a.getAttemptId().equals(inv.getArgument(0)) && a.getQuestionId().equals(inv.getArgument(1)));
            return 1;
        });
        when(answers.save(any(QuizAnswer.class))).thenAnswer(inv -> {
            saved.add(inv.getArgument(0));
            return inv.getArgument(0);
        });

        service = new ExamAttemptService(items, exams, questions, choices, attempts, answers, enrollments,
                sequence, lectures);
        Field f = ExamAttemptService.class.getDeclaredField("em");
        f.setAccessible(true);
        f.set(service, em);
    }

    private QuizAttempt startAndTrack() {
        AttemptStart start = service.start(user, item.getId(), false, DEVICE);
        QuizAttempt a = history.isEmpty() ? null : history.get(0);
        // the service saved a new attempt: find it through the save mock's argument
        org.mockito.ArgumentCaptor<QuizAttempt> captor = org.mockito.ArgumentCaptor.forClass(QuizAttempt.class);
        org.mockito.Mockito.verify(attempts, org.mockito.Mockito.atLeastOnce()).save(captor.capture());
        a = captor.getAllValues().stream().filter(x -> x.getId().equals(start.attempt_id())).findFirst().orElseThrow();
        when(em.find(QuizAttempt.class, a.getId(), LockModeType.PESSIMISTIC_WRITE)).thenReturn(a);
        when(attempts.findById(a.getId())).thenReturn(java.util.Optional.of(a));
        return a;
    }

    @Test
    void editsDuringAnAttemptDoNotChangeItsGradingReviewOrTimer() {
        QuizAttempt running = startAndTrack();
        assertThat(running.getSnapshot().questions()).hasSize(2);
        assertThat(running.getSnapshot().duration_minutes()).isEqualTo(10);

        // The student answers both questions right, as the exam stood at start.
        service.saveAnswer(user, running.getId(), q1.getId(), List.of(q1Right.getId()), DEVICE);
        service.saveAnswer(user, running.getId(), q2.getId(), List.of(q2Right.getId()), DEVICE);

        // Teacher edits mid-attempt: flips q1's correct choice, bumps its points,
        // deletes q2, raises the pass mark, cuts the duration.
        q1Right.setCorrect(false);
        q1Wrong.setCorrect(true);
        q1.setPoints(50);
        q1.setText("edited");
        exam.setPassPercentage(100);
        exam.setDurationMinutes(1);
        when(questions.findByExamItemIdOrderBySortOrderAsc(item.getId())).thenReturn(List.of(q1));
        when(choices.findByQuestionIdInOrderBySortOrderAsc(anyList())).thenReturn(List.of(q1Right, q1Wrong));

        // A saved answer to the deleted question still counts; the timer is the old one.
        service.saveAnswer(user, running.getId(), q2.getId(), List.of(q2Right.getId()), DEVICE);
        AttemptResult result = service.submit(user, running.getId(), List.of(), DEVICE);

        assertThat(result.score_pct()).isEqualByComparingTo("100.00");
        assertThat(result.passed()).isTrue();
        assertThat(result.total()).isEqualTo(2);
        assertThat(result.total_points()).isEqualByComparingTo("5.00");
        assertThat(result.duration_minutes()).isEqualTo(10);

        // The finished attempt's review still shows the questions as they were.
        AttemptReview review = service.review(user, running.getId());
        assertThat(review.questions()).hasSize(2);
        var r1 = review.questions().stream().filter(q -> q.id().equals(q1.getId())).findFirst().orElseThrow();
        assertThat(r1.text()).isEqualTo("1 + 1");
        assertThat(r1.points()).isEqualTo(2);
        assertThat(r1.earned()).isEqualTo(2);
        assertThat(r1.choices().stream().filter(c -> c.is_correct()).map(c -> c.id()))
                .containsExactly(q1Right.getId());
        assertThat(review.duration_minutes()).isEqualTo(10);

        // Editing again after it finished changes nothing either.
        q1Wrong.setText("changed later");
        assertThat(service.review(user, running.getId()).questions()).hasSize(2);

        // A NEW attempt sees the edited exam.
        history.add(0, running);
        QuizAttempt next = startAndTrack();
        assertThat(next.getSnapshot().questions()).hasSize(1);
        assertThat(next.getSnapshot().pass_percentage()).isEqualTo(100);
        assertThat(next.getSnapshot().duration_minutes()).isEqualTo(1);
        assertThat(next.getSnapshot().questions().get(0).text()).isEqualTo("edited");
        service.saveAnswer(user, next.getId(), q1.getId(), List.of(q1Right.getId()), DEVICE); // the OLD right answer
        AttemptResult second = service.submit(user, next.getId(), List.of(), DEVICE);
        assertThat(second.score_pct()).isEqualByComparingTo("0.00");
        assertThat(second.passed()).isFalse();
    }

    @Test
    void anExamWithNoQuestionsCannotBeStarted() {
        when(questions.findByExamItemIdOrderBySortOrderAsc(item.getId())).thenReturn(List.of());
        assertThatThrownBy(() -> service.start(user, item.getId(), false, DEVICE))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("لا يحتوي على أسئلة");
    }

    @Test
    void aDraftCannotBeStarted() {
        item.setPublishedAt(null);
        assertThatThrownBy(() -> service.start(user, item.getId(), false, DEVICE))
                .isInstanceOf(com.online.common.exception.ResourceNotFoundException.class);
    }

    @Test
    void theSnapshotSurvivesAJsonRoundTrip() throws Exception {
        ExamSnapshot snap = ExamSnapshot.of(exam, List.of(q2, q1), java.util.Map.of(
                q1.getId(), List.of(q1Right, q1Wrong), q2.getId(), List.of(q2Right, q2Wrong)));
        ObjectMapper json = new ObjectMapper();
        String text = json.writeValueAsString(snap);
        assertThat(text).contains("\"duration_minutes\":10").contains("\"pass_percentage\":50")
                .doesNotContain("totalPoints").doesNotContain("byId");
        ExamSnapshot back = json.readValue(text, ExamSnapshot.class);
        assertThat(back).isEqualTo(snap);
        assertThat(back.questions().get(0).id()).isEqualTo(q2.getId()); // attempt order kept
    }

    private Question question(String text, int points) {
        Question q = new Question();
        q.setExamItemId(item.getId());
        q.setText(text);
        q.setPoints(points);
        return q;
    }

    private static Choice choice(Question q, String text, boolean correct) {
        Choice c = new Choice();
        c.setQuestionId(q.getId());
        c.setText(text);
        c.setCorrect(correct);
        return c;
    }
}

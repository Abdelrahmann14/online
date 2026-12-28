package com.online.exam;

import com.online.catalog.item.Exam;
import com.online.catalog.item.ExamRepository;
import com.online.catalog.item.ItemSequence;
import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.enrollment.EnrollmentRepository;
import com.online.exam.dto.ExamDtos.ActiveAttempt;
import com.online.exam.dto.ExamDtos.AnswerInput;
import com.online.exam.dto.ExamDtos.AttemptResult;
import com.online.exam.dto.ExamDtos.AttemptStart;
import com.online.exam.dto.ExamDtos.ExamInfo;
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
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Resuming, the end of the time, and an attempt whose surroundings changed while it ran. */
class AttemptRulesTest {

    private static final String PHONE = "phone";
    private static final String LAPTOP = "laptop";

    private final LectureItemRepository items = mock(LectureItemRepository.class);
    private final ExamRepository exams = mock(ExamRepository.class);
    private final QuestionRepository questions = mock(QuestionRepository.class);
    private final ChoiceRepository choices = mock(ChoiceRepository.class);
    private final QuizAttemptRepository attempts = mock(QuizAttemptRepository.class);
    private final QuizAnswerRepository answers = mock(QuizAnswerRepository.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final ItemSequence sequence = mock(ItemSequence.class);
    private final EntityManager em = mock(EntityManager.class);

    private final UUID user = UUID.randomUUID();
    private final LectureItem item = new LectureItem();
    private final Exam exam = new Exam();
    private final Question q1 = question("1 + 1");
    private final Question q2 = question("2 + 2");
    private final Choice q1Right = choice(q1, "2", true);
    private final Choice q1Wrong = choice(q1, "3", false);
    private final Choice q2Right = choice(q2, "4", true);
    private final Choice q2Wrong = choice(q2, "5", false);
    private final List<QuizAttempt> history = new ArrayList<>();
    private final List<QuizAnswer> saved = new ArrayList<>();
    private ExamAttemptService service;

    @BeforeEach
    void setUp() {
        item.setLectureId(UUID.randomUUID());
        item.setType("exam");
        item.setPublishedAt(Instant.now());
        exam.setLectureItemId(item.getId());
        exam.setName("امتحان");
        exam.setDurationMinutes(10);
        exam.setPassPercentage(50);

        when(items.findById(item.getId())).thenReturn(Optional.of(item));
        when(exams.findById(item.getId())).thenReturn(Optional.of(exam));
        enrolled(true);
        when(attempts.findByUserIdAndExamItemIdOrderByAttemptNoDesc(user, item.getId())).thenReturn(history);
        when(attempts.findByUserIdAndStatusOrderByStartedAtDesc(user, "in_progress")).thenAnswer(inv ->
                history.stream().filter(a -> "in_progress".equals(a.getStatus())).toList());
        when(questions.findByExamItemIdOrderBySortOrderAsc(item.getId())).thenReturn(List.of(q1, q2));
        when(choices.findByQuestionIdInOrderBySortOrderAsc(anyList()))
                .thenReturn(List.of(q1Right, q1Wrong, q2Right, q2Wrong));
        when(answers.findByAttemptId(any())).thenAnswer(inv -> saved.stream()
                .filter(a -> a.getAttemptId().equals(inv.getArgument(0))).toList());
        when(answers.deleteForQuestion(any(), any())).thenAnswer(inv -> {
            saved.removeIf(a -> a.getQuestionId().equals(inv.getArgument(1)));
            return 1;
        });
        when(answers.save(any(QuizAnswer.class))).thenAnswer(inv -> {
            saved.add(inv.getArgument(0));
            return inv.getArgument(0);
        });
        when(attempts.countByUserIdAndExamItemId(user, item.getId())).thenAnswer(inv -> (long) history.size());
        when(attempts.findById(any())).thenAnswer(inv ->
                history.stream().filter(a -> a.getId().equals(inv.getArgument(0))).findFirst());
        // The rule itself is one SQL statement; here it answers by who holds the attempt.
        when(attempts.holdDevice(any(), any(), anyInt())).thenAnswer(inv -> {
            QuizAttempt a = history.stream().filter(x -> x.getId().equals(inv.getArgument(0))).findFirst().orElseThrow();
            boolean free = a.getDeviceKey() == null || a.getDeviceKey().equals(inv.getArgument(1))
                    || a.getDeviceSeenAt().isBefore(Instant.now().minusSeconds(inv.<Integer>getArgument(2)));
            if (!free) return 0;
            a.setDeviceKey(inv.getArgument(1));
            a.setDeviceSeenAt(Instant.now());
            return 1;
        });
        service = new ExamAttemptService(items, exams, questions, choices, attempts, answers, enrollments,
                sequence, mock(LectureRepository.class));
        ReflectionTestUtils.setField(service, "em", em);
    }

    private void enrolled(boolean yes) {
        when(enrollments.existsByUserIdAndLectureIdAndStatus(eq(user), eq(item.getLectureId()), anyString())).thenReturn(yes);
    }

    /** An unfinished attempt that began {@code ago}. */
    private QuizAttempt running(Duration ago) {
        QuizAttempt a = new QuizAttempt();
        a.setUserId(user);
        a.setExamItemId(item.getId());
        a.setAttemptNo(history.size() + 1);
        a.setStatus("in_progress");
        a.setStartedAt(Instant.now().minus(ago));
        a.setSnapshot(ExamSnapshot.of(exam, List.of(q1, q2), java.util.Map.of(
                q1.getId(), List.of(q1Right, q1Wrong), q2.getId(), List.of(q2Right, q2Wrong))));
        history.add(0, a);
        when(em.find(QuizAttempt.class, a.getId(), LockModeType.PESSIMISTIC_WRITE)).thenReturn(a);
        return a;
    }

    @Test
    void goingOnWithAnAttemptThatIsOverNeverStartsAnother() {
        QuizAttempt over = running(Duration.ofMinutes(12));

        assertThatThrownBy(() -> service.start(user, item.getId(), true, PHONE))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("انتهت محاولتك");

        assertThat(over.getStatus()).isEqualTo("expired");
        verify(attempts, never()).save(org.mockito.ArgumentMatchers.argThat(a -> !a.getId().equals(over.getId())));
        // Asked for plainly, a new one does start.
        assertThat(service.start(user, item.getId(), false, PHONE).resumed()).isFalse();
    }

    @Test
    void goingOnWithARunningAttemptReturnsIt() {
        QuizAttempt a = running(Duration.ofMinutes(3));
        AttemptStart start = service.start(user, item.getId(), true, PHONE);
        assertThat(start.resumed()).isTrue();
        assertThat(start.attempt_id()).isEqualTo(a.getId());
    }

    @Test
    void anItemPutBeforeARunningExamDoesNotShutTheStudentOut() {
        running(Duration.ofMinutes(3));
        when(sequence.blocker(user, item)).thenReturn(new LectureItem());
        ExamInfo info = service.info(user, item.getId(), PHONE);
        assertThat(info.resumable()).isTrue();
        assertThat(info.blocked()).isFalse();
        assertThat(info.can_attempt()).isTrue();
    }

    @Test
    void anAttemptOnALectureTakenBackDoesNotHoldTheStudent() {
        QuizAttempt a = running(Duration.ofMinutes(3));
        ActiveAttempt active = service.active(user);
        assertThat(active.attempt_id()).isEqualTo(a.getId());

        enrolled(false);
        assertThat(service.active(user)).isNull();
        assertThat(a.getStatus()).isEqualTo("in_progress"); // given back in time, it goes on
        assertThat(service.info(user, item.getId(), PHONE).locked()).isTrue();
    }

    @Test
    void handingInFromTheDeadlineOnCountsAsTimeUp() {
        QuizAttempt a = running(Duration.ofMinutes(10).plusSeconds(5));
        AttemptResult r = service.submit(user, a.getId(), List.of(new AnswerInput(q1.getId(), List.of(q1Right.getId()))), PHONE);
        assertThat(r.auto_submitted()).isTrue();
        assertThat(r.status()).isEqualTo("expired");
        assertThat(r.correct()).isEqualTo(1); // still within the grace: the last answers count
        assertThat(r.time_spent_seconds()).isEqualTo(600);
        assertThat(a.getSubmittedAt()).isEqualTo(a.getStartedAt().plus(Duration.ofMinutes(10)));
    }

    @Test
    void afterTheGraceNothingSentCounts() {
        QuizAttempt a = running(Duration.ofMinutes(11).plusSeconds(5));
        AttemptResult r = service.submit(user, a.getId(), List.of(new AnswerInput(q1.getId(), List.of(q1Right.getId()))), PHONE);
        assertThat(r.auto_submitted()).isTrue();
        assertThat(r.correct()).isZero();
        assertThatThrownBy(() -> service.saveAnswer(user, a.getId(), q1.getId(), List.of(q1Right.getId()), PHONE))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(saved).isEmpty();
    }

    @Test
    void handingInOnlyWhatThisDeviceHasLeftKeepsTheOtherDevicesAnswers() {
        QuizAttempt a = running(Duration.ofMinutes(3));
        service.saveAnswer(user, a.getId(), q1.getId(), List.of(q1Right.getId()), PHONE); // the other device
        AttemptResult r = service.submit(user, a.getId(), List.of(
                new AnswerInput(q2.getId(), List.of(q2Wrong.getId())),
                new AnswerInput(q2.getId(), List.of(q2Right.getId()))), PHONE); // sent twice: the last one counts
        assertThat(r.correct()).isEqualTo(2);
        assertThat(r.auto_submitted()).isFalse();
        assertThat(r.pass_percentage()).isEqualTo(50);
    }

    @Test
    void anotherDeviceIsKeptOutWhileTheFirstHasTheExamOpen() {
        QuizAttempt a = running(Duration.ofMinutes(3));
        service.start(user, item.getId(), true, PHONE);

        assertThat(service.info(user, item.getId(), LAPTOP).elsewhere()).isTrue();
        assertThat(service.info(user, item.getId(), PHONE).elsewhere()).isFalse();
        assertElsewhere(() -> service.start(user, item.getId(), true, LAPTOP));
        assertElsewhere(() -> service.start(user, item.getId(), false, LAPTOP));
        assertElsewhere(() -> service.saveAnswer(user, a.getId(), q1.getId(), List.of(q1Right.getId()), LAPTOP));
        assertElsewhere(() -> service.stillHere(user, a.getId(), LAPTOP));
        assertElsewhere(() -> service.submit(user, a.getId(), List.of(), LAPTOP));
        assertThat(saved).isEmpty();
        assertThat(a.getStatus()).isEqualTo("in_progress");

        // The phone went silent: the laptop goes on, and the phone is the one kept out.
        a.setDeviceSeenAt(Instant.now().minusSeconds(ExamAttemptService.DEVICE_SILENT_SECONDS + 5));
        assertThat(service.info(user, item.getId(), LAPTOP).elsewhere()).isFalse();
        assertThat(service.start(user, item.getId(), true, LAPTOP).resumed()).isTrue();
        assertElsewhere(() -> service.stillHere(user, a.getId(), PHONE));

        // Once handed in there is nothing to hold: any device reads the result.
        service.submit(user, a.getId(), List.of(), LAPTOP);
        assertThat(service.submit(user, a.getId(), List.of(), PHONE).status()).isEqualTo("submitted");
    }

    private static void assertElsewhere(org.assertj.core.api.ThrowableAssert.ThrowingCallable call) {
        assertThatThrownBy(call).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.LOCKED));
    }

    @Test
    void rightAnswersWaitForTheLastAttemptWhenTheTeacherWantsThat() {
        exam.setMaxAttempts(2);
        exam.setAnswersMode("last_attempt");
        QuizAttempt first = running(Duration.ofMinutes(3));
        AttemptResult r = service.submit(user, first.getId(), List.of(), PHONE);
        assertThat(r.result_visible()).isTrue(); // the score shows all the same
        assertThat(r.score_pct()).isNotNull();
        assertThat(r.answers_visible()).isFalse();
        assertThatThrownBy(() -> service.review(user, first.getId()))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("بعد استخدام كل المحاولات");

        // The teacher may change it at any time, also for attempts already made.
        exam.setAnswersMode("each_attempt");
        assertThat(service.review(user, first.getId()).questions()).hasSize(2);
        exam.setAnswersMode("last_attempt");

        QuizAttempt last = running(Duration.ofMinutes(3));
        assertThat(service.submit(user, last.getId(), List.of(), PHONE).answers_visible()).isTrue();
        assertThat(service.review(user, last.getId()).questions()).hasSize(2);
        assertThat(service.review(user, first.getId()).questions()).hasSize(2);

        // A hidden result hides the answers whatever the attempts.
        exam.setResultMode("hidden");
        assertThatThrownBy(() -> service.review(user, last.getId())).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void theResultKeepsTheAttemptsOwnPassMark() {
        QuizAttempt a = running(Duration.ofMinutes(3));
        exam.setPassPercentage(90);
        assertThat(service.submit(user, a.getId(), null, PHONE).pass_percentage()).isEqualTo(50);
    }

    @Test
    void aQuestionStillWaitingForItsPictureIsNotAsked() {
        q2.setText("  ");
        assertThat(service.info(user, item.getId(), PHONE).question_count()).isEqualTo(1);
        assertThat(service.start(user, item.getId(), false, PHONE).questions()).extracting(q -> q.id()).containsExactly(q1.getId());

        q2.setImageUpdatedAt(Instant.now());
        assertThat(service.info(user, item.getId(), PHONE).question_count()).isEqualTo(2);
    }

    private Question question(String text) {
        Question q = new Question();
        q.setExamItemId(item.getId());
        q.setText(text);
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

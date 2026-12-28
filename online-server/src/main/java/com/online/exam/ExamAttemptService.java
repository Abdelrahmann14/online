package com.online.exam;

import com.online.catalog.item.Exam;
import com.online.catalog.item.ExamRepository;
import com.online.catalog.item.ItemSequence;
import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.catalog.lecture.Lecture;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.ApplicationException;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.enrollment.EnrollmentRepository;
import com.online.exam.ExamSnapshot.SnapQuestion;
import com.online.exam.dto.ExamDtos.ActiveAttempt;
import com.online.exam.dto.ExamDtos.AnswerInput;
import com.online.exam.dto.ExamDtos.AttemptResult;
import com.online.exam.dto.ExamDtos.AttemptReview;
import com.online.exam.dto.ExamDtos.AttemptStart;
import com.online.exam.dto.ExamDtos.ExamInfo;
import com.online.exam.dto.ExamDtos.QuizResultRow;
import com.online.exam.dto.ExamDtos.ReviewChoice;
import com.online.exam.dto.ExamDtos.ReviewQuestion;
import com.online.exam.dto.ExamDtos.SavedAnswer;
import com.online.exam.dto.ExamDtos.StudentChoice;
import com.online.exam.dto.ExamDtos.StudentQuestion;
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
import jakarta.persistence.PersistenceContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Student exam-taking (v2): answers are autosaved per question, the question
 * order is random per attempt, and an attempt whose time ran out is graded from
 * what was saved (status expired, auto_submitted). Every write/finalize takes a
 * row lock on the attempt (SELECT ... FOR UPDATE) so the sweeper, autosave and
 * a manual submit can never grade the same attempt twice.
 * <p>
 * An attempt runs on the exam as it was when it started ({@link ExamSnapshot},
 * V34): the deadline, autosave validation, grading, results and review all read
 * the snapshot, so a teacher's later edits only reach attempts started after them.
 * When results and right answers show is read from the live exam: the teacher may
 * change that at any time.
 * <p>
 * A running attempt is open on one device at a time ({@link #requireDevice}). A
 * "device" is a sign-in: every tab of one browser shares it.
 */
@Service
public class ExamAttemptService {

    /** Seconds after the deadline autosave/submit writes are still accepted. */
    static final long GRACE_SECONDS = 60;

    /**
     * How long after its last sign of life a device keeps the attempt. The exam
     * page reports every 25 seconds; browsers slow a page in the background
     * down to once a minute.
     */
    static final int DEVICE_SILENT_SECONDS = 90;

    private static final String IN_PROGRESS = "in_progress";

    private final LectureItemRepository items;
    private final ExamRepository exams;
    private final QuestionRepository questions;
    private final ChoiceRepository choices;
    private final QuizAttemptRepository attempts;
    private final QuizAnswerRepository answers;
    private final EnrollmentRepository enrollments;
    private final ItemSequence sequence;
    private final LectureRepository lectures;

    @PersistenceContext
    private EntityManager em;

    public ExamAttemptService(LectureItemRepository items, ExamRepository exams, QuestionRepository questions,
                              ChoiceRepository choices, QuizAttemptRepository attempts, QuizAnswerRepository answers,
                              EnrollmentRepository enrollments, ItemSequence sequence,
                              LectureRepository lectures) {
        this.items = items;
        this.exams = exams;
        this.questions = questions;
        this.choices = choices;
        this.attempts = attempts;
        this.answers = answers;
        this.enrollments = enrollments;
        this.sequence = sequence;
        this.lectures = lectures;
    }

    /* ───────────────────────── info / start ───────────────────────── */

    @Transactional
    public ExamInfo info(UUID userId, UUID examItemId, String device) {
        LectureItem item = requireExamItem(examItemId);
        Exam exam = requireExamConfig(examItemId);
        List<QuizAttempt> history = attempts.findByUserIdAndExamItemIdOrderByAttemptNoDesc(userId, examItemId);
        QuizAttempt open = openAttempt(history);
        if (open != null && isOverdue(open)) {
            finalizeLoaded(open);
            open = openAttempt(history);
        }
        // A draft does not exist for students, except to finish an attempt
        // started before it was unpublished.
        if (!item.isPublished() && open == null) {
            throw new ResourceNotFoundException("الامتحان غير موجود");
        }
        boolean locked = !hasAccess(userId, item.getLectureId());
        long used = history.size();
        boolean resumable = !locked && open != null;
        // A running attempt is finished whatever moved in front of it since.
        boolean blocked = !locked && !resumable && sequence.blocker(userId, item) != null;
        List<Question> qs = askable(examItemId);
        boolean canAttempt = !locked && !blocked && (resumable
                || (item.isPublished() && !qs.isEmpty()
                    && (exam.getMaxAttempts() == null || used < exam.getMaxAttempts())));
        BigDecimal best = !exam.resultVisibleAt(Instant.now()) ? null : history.stream()
                .filter(a -> !IN_PROGRESS.equals(a.getStatus()))
                .map(QuizAttempt::getScorePct).filter(s -> s != null)
                .max(BigDecimal::compareTo).orElse(null);
        int totalPoints = qs.stream().mapToInt(Question::getPoints).sum();
        return new ExamInfo(examItemId, exam.getName(), exam.getDurationMinutes(), exam.getPassPercentage(),
                exam.getMaxAttempts(), used, canAttempt, best, locked, resumable, blocked,
                qs.size(), totalPoints, exam.getResultMode(), exam.getResultAt(), item.getLectureId(),
                exam.getAnswersMode(), resumable && isOnAnotherDevice(open, device));
    }

    /**
     * Starts a new attempt, or RESUMES the student's unfinished one (same
     * deadline, same questions, saved answers). An overdue unfinished attempt
     * is first graded from its saved answers and closed as expired. A new
     * attempt freezes the exam as it is now (see {@link ExamSnapshot}).
     * <p>
     * {@code resumeOnly}: the student asked to go on with the unfinished one. If
     * it is over by now, that is said (409) instead of quietly using up another
     * attempt; closing it is committed all the same (noRollbackFor).
     */
    @Transactional(noRollbackFor = ApplicationException.class)
    public AttemptStart start(UUID userId, UUID examItemId, boolean resumeOnly, String device) {
        LectureItem item = requireExamItem(examItemId);
        Exam exam = requireExamConfig(examItemId);
        if (!hasAccess(userId, item.getLectureId())) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "أنت غير مشترك في هذه المحاضرة");
        }
        attempts.lockStart("exam-start:" + userId + ":" + examItemId);
        List<QuizAttempt> history = attempts.findByUserIdAndExamItemIdOrderByAttemptNoDesc(userId, examItemId);
        QuizAttempt open = openAttempt(history);
        if (open != null) {
            if (!isOverdue(open)) {
                requireDevice(open, device);
                return toStart(open, exam, item, true);
            }
            finalizeLoaded(open);
        }
        if (resumeOnly) {
            throw new BusinessRuleException("انتهت محاولتك السابقة وتم تسليمها بإجاباتك المسجلة");
        }
        if (!item.isPublished()) {
            throw new ResourceNotFoundException("الامتحان غير موجود");
        }
        sequence.requireOpen(userId, item);
        long used = history.size();
        if (exam.getMaxAttempts() != null && used >= exam.getMaxAttempts()) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "لقد استنفدت عدد المحاولات المتاحة");
        }
        List<Question> qs = new ArrayList<>(askable(examItemId));
        if (qs.isEmpty()) {
            throw new BusinessRuleException("هذا الامتحان لا يحتوي على أسئلة بعد");
        }
        Collections.shuffle(qs);
        ExamSnapshot snapshot = ExamSnapshot.of(exam, qs, choicesByQuestion(qs));

        QuizAttempt attempt = new QuizAttempt();
        attempt.setUserId(userId);
        attempt.setExamItemId(examItemId);
        attempt.setAttemptNo((int) used + 1);
        attempt.setStatus(IN_PROGRESS);
        attempt.setStartedAt(Instant.now());
        attempt.setQuestionOrder(qs.stream().map(Question::getId).toArray(UUID[]::new));
        attempt.setSnapshot(snapshot);
        attempt.setDeviceKey(device);
        attempt.setDeviceSeenAt(attempt.getStartedAt());
        attempts.save(attempt);
        return toStart(attempt, exam, item, false);
    }

    private AttemptStart toStart(QuizAttempt attempt, Exam exam, LectureItem item, boolean resumed) {
        ExamSnapshot snap = snapshotOf(attempt);
        List<StudentQuestion> studentQs = snap.questions().stream().map(q -> new StudentQuestion(
                q.id(), q.text(), q.points(), q.image_version() != null, q.image_version(), q.multi(),
                q.choices().stream().map(c -> new StudentChoice(c.id(), c.text())).toList()))
                .toList();
        List<SavedAnswer> saved = new ArrayList<>();
        chosenByQuestion(attempt.getId()).forEach((qid, ids) -> saved.add(new SavedAnswer(qid, List.copyOf(ids))));
        return new AttemptStart(attempt.getId(), attempt.getStartedAt(), deadline(attempt, snap), Instant.now(),
                snap.duration_minutes(), resumed, exam.getName(), item.getLectureId(), studentQs, saved);
    }

    /* ───────────────────────── autosave / submit ───────────────────────── */

    /**
     * Replaces the chosen set of one question (empty = clear). 409 when the
     * attempt is closed or its time (plus grace) is up - in the latter case the
     * attempt is finalized first, and that finalization is committed
     * (noRollbackFor) even though the call answers 409.
     * <p>
     * Questions and choices are checked against the attempt's snapshot: a
     * question outside it is a no-op and choice ids not on the question are
     * dropped (see {@link #validChoiceIds}), never an error, so a client can't
     * get stuck retrying the same write.
     */
    @Transactional(noRollbackFor = BusinessRuleException.class)
    public void saveAnswer(UUID userId, UUID attemptId, UUID questionId, List<UUID> choiceIds, String device) {
        QuizAttempt attempt = requireRunning(userId, attemptId, device);
        SnapQuestion q = questionId == null ? null : snapshotOf(attempt).byId().get(questionId);
        if (q == null) return; // not a question of this attempt: nothing to keep
        writeAnswer(attempt, q, choiceIds);
    }

    /**
     * The exam page is still open on this device: it keeps the attempt. Answers
     * like {@link #saveAnswer}, so an idle page learns that its attempt was
     * closed (409) or is open somewhere else (423).
     */
    @Transactional(noRollbackFor = BusinessRuleException.class)
    public void stillHere(UUID userId, UUID attemptId, String device) {
        requireRunning(userId, attemptId, device);
    }

    /** The caller's attempt, locked, still running and open on this device; an overdue one is closed on the way. */
    private QuizAttempt requireRunning(UUID userId, UUID attemptId, String device) {
        QuizAttempt attempt = lockOwned(userId, attemptId);
        if (!IN_PROGRESS.equals(attempt.getStatus())) {
            throw new BusinessRuleException("تم إغلاق هذه المحاولة");
        }
        if (isOverdue(attempt)) {
            grade(attempt, true);
            throw new BusinessRuleException("انتهى الوقت، وتم تسليم المحاولة بإجاباتك المسجلة");
        }
        requireDevice(attempt, device);
        return attempt;
    }

    /** 423 while another device has the running attempt open; else it is this device's from now on. */
    private void requireDevice(QuizAttempt attempt, String device) {
        if (attempts.holdDevice(attempt.getId(), device, DEVICE_SILENT_SECONDS) == 0) {
            throw new BusinessRuleException(HttpStatus.LOCKED,
                    "الامتحان مفتوح الآن على جهاز آخر. أكمله من هناك، أو أغلقه هناك وانتظر دقيقتين ثم أكمله من هنا");
        }
    }

    /** The same rule as {@link QuizAttemptRepository#holdDevice}, only looked at. */
    private static boolean isOnAnotherDevice(QuizAttempt attempt, String device) {
        return attempt.getDeviceKey() != null && !attempt.getDeviceKey().equals(device)
                && attempt.getDeviceSeenAt() != null
                && !attempt.getDeviceSeenAt().isBefore(Instant.now().minusSeconds(DEVICE_SILENT_SECONDS));
    }

    /**
     * Final sync + grading. Past deadline + grace the sync is ignored and the
     * attempt is graded from what was autosaved in time. From the deadline on it
     * counts as ended by the clock (expired), whoever sent it. Submitting an
     * attempt that is already closed just returns its result. Answers for
     * questions outside the attempt's snapshot are skipped; a question sent
     * twice keeps its last answer.
     */
    @Transactional
    public AttemptResult submit(UUID userId, UUID attemptId, List<AnswerInput> sync, String device) {
        QuizAttempt attempt = lockOwned(userId, attemptId);
        Exam exam = requireExamConfig(attempt.getExamItemId());
        if (IN_PROGRESS.equals(attempt.getStatus())) {
            boolean overdue = isOverdue(attempt);
            if (!overdue) requireDevice(attempt, device);
            if (!overdue && sync != null && !sync.isEmpty()) {
                Map<UUID, SnapQuestion> byId = snapshotOf(attempt).byId();
                Map<UUID, List<UUID>> sent = new LinkedHashMap<>();
                for (AnswerInput in : sync) {
                    if (in != null && byId.containsKey(in.question_id())) sent.put(in.question_id(), in.choice_ids());
                }
                sent.forEach((id, choiceIds) -> writeAnswer(attempt, byId.get(id), choiceIds));
            }
            grade(attempt, overdue || isPast(deadline(attempt, snapshotOf(attempt))));
        }
        return toResult(attempt, exam, lectureIdOf(attempt.getExamItemId()));
    }

    /**
     * Replaces the chosen set of question {@code q}. Ids that are not among its
     * (snapshot) choices are dropped, never an error. More than one choice on a
     * single-answer question is kept as sent; grading counts it wrong.
     */
    private void writeAnswer(QuizAttempt attempt, SnapQuestion q, List<UUID> choiceIds) {
        Set<UUID> chosen = validChoiceIds(q.choiceIds(), choiceIds);
        answers.deleteForQuestion(attempt.getId(), q.id());
        Instant now = Instant.now();
        for (UUID choiceId : chosen) {
            QuizAnswer a = new QuizAnswer();
            a.setAttemptId(attempt.getId());
            a.setQuestionId(q.id());
            a.setChoiceId(choiceId);
            a.setAnsweredAt(now);
            answers.save(a);
        }
    }

    /** The requested ids that are in {@code valid}, without duplicates, in request order. */
    static Set<UUID> validChoiceIds(Collection<UUID> valid, List<UUID> requested) {
        Set<UUID> out = new LinkedHashSet<>();
        if (requested != null) {
            for (UUID id : requested) {
                if (id != null && valid.contains(id)) out.add(id);
            }
        }
        return out;
    }

    /* ───────────────────────── finalize / grade ───────────────────────── */

    /** Sweeper entry: grades one overdue attempt in its own transaction. */
    @Transactional
    public boolean finalizeIfOverdue(UUID attemptId) {
        QuizAttempt attempt = em.find(QuizAttempt.class, attemptId, LockModeType.PESSIMISTIC_WRITE);
        if (attempt == null || !IN_PROGRESS.equals(attempt.getStatus())) return false;
        if (!isOverdue(attempt)) return false;
        grade(attempt, true);
        return true;
    }

    /** Lazy finalize of an already-loaded attempt: lock + re-read, then grade if still overdue. */
    private void finalizeLoaded(QuizAttempt attempt) {
        em.refresh(attempt, LockModeType.PESSIMISTIC_WRITE);
        if (IN_PROGRESS.equals(attempt.getStatus()) && isOverdue(attempt)) {
            grade(attempt, true);
        }
    }

    /**
     * Grades the saved answers against the attempt's snapshot. The caller holds
     * the attempt's row lock.
     */
    private void grade(QuizAttempt attempt, boolean auto) {
        ExamSnapshot snap = snapshotOf(attempt);
        Instant deadline = deadline(attempt, snap);
        Instant submittedAt = auto && deadline != null ? deadline : Instant.now();
        ExamSnapshot.Grade g = snap.grade(chosenByQuestion(attempt.getId()));
        long spent = Math.max(0, Duration.between(attempt.getStartedAt(), submittedAt).getSeconds());
        if (snap.duration_minutes() > 0) spent = Math.min(spent, snap.duration_minutes() * 60L);

        attempt.setStatus(auto ? "expired" : "submitted");
        attempt.setAutoSubmitted(auto);
        attempt.setSubmittedAt(submittedAt);
        attempt.setScorePct(g.pct());
        attempt.setPassed(g.passed());
        attempt.setScorePoints(BigDecimal.valueOf(g.earned()).setScale(2, RoundingMode.HALF_UP));
        attempt.setTotalPoints(BigDecimal.valueOf(g.totalPoints()).setScale(2, RoundingMode.HALF_UP));
        attempt.setCorrectCount(g.correct());
        attempt.setTotalCount(snap.questions().size());
        attempt.setTimeSpentSeconds((int) Math.min(Integer.MAX_VALUE, spent));
        attempts.save(attempt);
    }

    /* ───────────────────────── results / review / active ───────────────────────── */

    @Transactional
    public List<QuizResultRow> results(UUID userId) {
        List<QuizAttempt> rows = attempts.findByUserIdOrderByStartedAtDesc(userId);
        if (rows.isEmpty()) return List.of();
        List<UUID> examIds = rows.stream().map(QuizAttempt::getExamItemId).distinct().toList();
        Map<UUID, Exam> examMap = exams.findByLectureItemIdIn(examIds)
                .stream().collect(Collectors.toMap(Exam::getLectureItemId, Function.identity()));
        Map<UUID, UUID> lectureOf = items.findAllById(examIds).stream()
                .collect(Collectors.toMap(LectureItem::getId, LectureItem::getLectureId));
        Map<UUID, String> lectureName = lectures.findAllById(new LinkedHashSet<>(lectureOf.values())).stream()
                .collect(Collectors.toMap(Lecture::getId, Lecture::getName));
        for (QuizAttempt a : rows) {
            if (IN_PROGRESS.equals(a.getStatus()) && isOverdue(a)) finalizeLoaded(a);
        }
        Instant now = Instant.now();
        Map<UUID, Long> used = rows.stream().collect(Collectors.groupingBy(QuizAttempt::getExamItemId, Collectors.counting()));
        return rows.stream()
                .filter(a -> !IN_PROGRESS.equals(a.getStatus()))
                .map(a -> {
                    Exam e = examMap.get(a.getExamItemId());
                    ExamSnapshot snap = a.getSnapshot();
                    boolean visible = e == null || e.resultVisibleAt(now);
                    Integer pass = snap != null ? Integer.valueOf(snap.pass_percentage())
                            : e != null ? e.getPassPercentage() : null;
                    int duration = snap != null ? snap.duration_minutes() : e != null ? e.getDurationMinutes() : 0;
                    return new QuizResultRow(a.getId(), a.getExamItemId(), lectureOf.get(a.getExamItemId()),
                            e != null ? e.getName() : "امتحان", a.getAttemptNo(), a.getStatus(),
                            a.isAutoSubmitted(), a.getSubmittedAt(), visible,
                            e != null ? e.resultAvailableAt() : null,
                            visible ? a.getScorePct() : null, visible ? a.getPassed() : null,
                            visible ? a.getScorePoints() : null, a.getTotalPoints(),
                            a.getTimeSpentSeconds(), duration, pass,
                            lectureName.get(lectureOf.get(a.getExamItemId())),
                            visible && (e == null || e.answersVisibleAfter(used.get(a.getExamItemId()))));
                })
                .toList();
    }

    @Transactional
    public AttemptReview review(UUID userId, UUID attemptId) {
        QuizAttempt attempt = attempts.findById(attemptId)
                .orElseThrow(() -> new ResourceNotFoundException("المحاولة غير موجودة"));
        if (!attempt.getUserId().equals(userId)) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "غير مسموح");
        }
        Exam exam = requireExamConfig(attempt.getExamItemId());
        if (IN_PROGRESS.equals(attempt.getStatus())) {
            finalizeLoaded(attempt);
            if (IN_PROGRESS.equals(attempt.getStatus())) {
                throw new BusinessRuleException("لم تكتمل المحاولة بعد");
            }
        }
        if (!exam.resultVisibleAt(Instant.now())) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "التصحيح غير متاح بعد");
        }
        if (!exam.answersVisibleAfter(attempts.countByUserIdAndExamItemId(userId, attempt.getExamItemId()))) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "تظهر الإجابات الصحيحة بعد استخدام كل المحاولات");
        }
        requireNoRunningAttempt(userId, attempt);
        ExamSnapshot snap = snapshotOf(attempt);
        Map<UUID, Set<UUID>> chosen = chosenByQuestion(attempt.getId());
        List<ReviewQuestion> out = snap.questions().stream().map(q -> {
            Set<UUID> mine = chosen.get(q.id());
            int earned = q.correct(mine) ? q.points() : 0;
            return new ReviewQuestion(q.id(), q.text(), q.points(), earned,
                    q.image_version() != null, q.image_version(), q.multi(),
                    mine == null ? List.of() : List.copyOf(mine),
                    q.choices().stream().map(c -> new ReviewChoice(c.id(), c.text(), c.correct())).toList());
        }).toList();
        return new AttemptReview(attempt.getId(), exam.getName(), attempt.getScorePct(), attempt.getPassed(),
                attempt.getScorePoints(), attempt.getTotalPoints(), attempt.getTimeSpentSeconds(),
                snap.duration_minutes(), out);
    }

    /**
     * The review shows which choices are correct: no review of an exam while
     * another attempt on it is still running. An overdue one is closed first.
     */
    private void requireNoRunningAttempt(UUID userId, QuizAttempt reviewed) {
        for (QuizAttempt a : attempts.findByUserIdAndExamItemIdOrderByAttemptNoDesc(userId, reviewed.getExamItemId())) {
            if (a.getId().equals(reviewed.getId()) || !IN_PROGRESS.equals(a.getStatus())) continue;
            if (isOverdue(a)) finalizeLoaded(a);
            if (IN_PROGRESS.equals(a.getStatus())) {
                throw new BusinessRuleException("لا يمكن عرض التصحيح أثناء محاولة جارية لهذا الامتحان. سلّم المحاولة أولًا");
            }
        }
    }

    /**
     * The caller's running (not overdue) attempt, or null. Overdue ones are
     * finalized on the way. The student area sends its owner back to it from every
     * page, so one they can no longer go on with (the lecture was taken back,
     * e.g. its code was cancelled) is left out: it would lock them out of
     * everything.
     */
    @Transactional
    public ActiveAttempt active(UUID userId) {
        for (QuizAttempt a : attempts.findByUserIdAndStatusOrderByStartedAtDesc(userId, IN_PROGRESS)) {
            Exam exam = exams.findById(a.getExamItemId()).orElse(null);
            if (exam == null) continue;
            if (isOverdue(a)) {
                finalizeLoaded(a);
                continue;
            }
            UUID lectureId = lectureIdOf(a.getExamItemId());
            if (!hasAccess(userId, lectureId)) continue;
            return new ActiveAttempt(a.getId(), a.getExamItemId(), lectureId,
                    exam.getName(), deadline(a, snapshotOf(a)));
        }
        return null;
    }

    private AttemptResult toResult(QuizAttempt a, Exam exam, UUID lectureId) {
        boolean visible = !IN_PROGRESS.equals(a.getStatus()) && exam.resultVisibleAt(Instant.now());
        int answered = chosenByQuestion(a.getId()).size();
        return new AttemptResult(a.getId(), a.getStatus(), a.isAutoSubmitted(), visible, exam.resultAvailableAt(),
                visible ? a.getScorePct() : null, visible ? a.getPassed() : null,
                visible ? a.getCorrectCount() : null, a.getTotalCount(),
                visible ? a.getScorePoints() : null, a.getTotalPoints(),
                a.getTimeSpentSeconds(), snapshotOf(a).duration_minutes(), answered, a.getExamItemId(), lectureId,
                snapshotOf(a).pass_percentage(),
                visible && exam.answersVisibleAfter(attempts.countByUserIdAndExamItemId(a.getUserId(), a.getExamItemId())));
    }

    /* ───────────────────────── helpers ───────────────────────── */

    /**
     * The attempt's frozen exam. Every row has one since V34; should one be
     * missing, it is rebuilt from the live exam (the pre-V34 behaviour) and kept.
     */
    private ExamSnapshot snapshotOf(QuizAttempt attempt) {
        if (attempt.getSnapshot() != null) return attempt.getSnapshot();
        Exam exam = requireExamConfig(attempt.getExamItemId());
        List<Question> qs = liveOrdered(attempt);
        ExamSnapshot snap = ExamSnapshot.of(exam, qs, choicesByQuestion(qs));
        attempt.setSnapshot(snap);
        return snap;
    }

    /** Live questions in the attempt's stored order (legacy fallback only). */
    private List<Question> liveOrdered(QuizAttempt attempt) {
        List<Question> qs = questions.findByExamItemIdOrderBySortOrderAsc(attempt.getExamItemId());
        UUID[] order = attempt.getQuestionOrder();
        if (order == null || order.length == 0) return qs;
        Map<UUID, Question> byId = new LinkedHashMap<>();
        qs.forEach(q -> byId.put(q.getId(), q));
        List<Question> out = new ArrayList<>(qs.size());
        for (UUID id : order) {
            Question q = byId.remove(id);
            if (q != null) out.add(q);
        }
        out.addAll(byId.values());
        return out;
    }

    private Map<UUID, List<Choice>> choicesByQuestion(List<Question> qs) {
        return qs.isEmpty() ? Map.of()
                : choices.findByQuestionIdInOrderBySortOrderAsc(qs.stream().map(Question::getId).toList())
                    .stream().collect(Collectors.groupingBy(Choice::getQuestionId));
    }

    /** question id -> chosen choice ids (pre-v2 null-choice rows ignored). Only answered questions appear. */
    private Map<UUID, Set<UUID>> chosenByQuestion(UUID attemptId) {
        Map<UUID, Set<UUID>> out = new HashMap<>();
        for (QuizAnswer a : answers.findByAttemptId(attemptId)) {
            if (a.getChoiceId() == null) continue;
            out.computeIfAbsent(a.getQuestionId(), k -> new LinkedHashSet<>()).add(a.getChoiceId());
        }
        return out;
    }

    /** Owner-only, with the attempt row locked for the rest of the transaction. */
    private QuizAttempt lockOwned(UUID userId, UUID attemptId) {
        QuizAttempt attempt = em.find(QuizAttempt.class, attemptId, LockModeType.PESSIMISTIC_WRITE);
        if (attempt == null) {
            throw new ResourceNotFoundException("المحاولة غير موجودة");
        }
        if (!attempt.getUserId().equals(userId)) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "غير مسموح");
        }
        return attempt;
    }

    private static QuizAttempt openAttempt(List<QuizAttempt> history) {
        return history.stream().filter(a -> IN_PROGRESS.equals(a.getStatus())).findFirst().orElse(null);
    }

    /** The attempt's deadline from its snapshot's duration; null = untimed. */
    static Instant deadline(QuizAttempt attempt, ExamSnapshot snap) {
        return snap.duration_minutes() > 0
                ? attempt.getStartedAt().plus(Duration.ofMinutes(snap.duration_minutes())) : null;
    }

    /** Past the deadline plus the grace autosave/submit allow. Untimed never is. */
    private boolean isOverdue(QuizAttempt attempt) {
        Instant deadline = deadline(attempt, snapshotOf(attempt));
        return deadline != null && isPast(deadline.plusSeconds(GRACE_SECONDS));
    }

    private static boolean isPast(Instant when) {
        return when != null && !Instant.now().isBefore(when);
    }

    /** The exam's questions a student can be given, in the teacher's order. */
    private List<Question> askable(UUID examItemId) {
        return questions.findByExamItemIdOrderBySortOrderAsc(examItemId).stream().filter(Question::isAskable).toList();
    }

    private UUID lectureIdOf(UUID examItemId) {
        return items.findById(examItemId).map(LectureItem::getLectureId).orElse(null);
    }

    private boolean hasAccess(UUID userId, UUID lectureId) {
        return enrollments.existsByUserIdAndLectureIdAndStatus(userId, lectureId, "active");
    }

    private LectureItem requireExamItem(UUID examItemId) {
        LectureItem item = items.findById(examItemId)
                .orElseThrow(() -> new ResourceNotFoundException("الامتحان غير موجود"));
        if (!"exam".equals(item.getType())) {
            throw new BusinessRuleException("هذا العنصر ليس امتحاناً");
        }
        return item;
    }

    private Exam requireExamConfig(UUID examItemId) {
        return exams.findById(examItemId)
                .orElseThrow(() -> new ResourceNotFoundException("إعداد الامتحان غير موجود"));
    }
}

package com.online.exam;

import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import com.online.exam.dto.ExamDtos.ChoiceDto;
import com.online.exam.dto.ExamDtos.ChoiceInput;
import com.online.exam.dto.ExamDtos.QuestionDto;
import com.online.exam.dto.ExamDtos.QuestionRequest;
import com.online.exam.entity.Choice;
import com.online.exam.entity.Question;
import com.online.exam.repository.ChoiceRepository;
import com.online.exam.repository.QuestionRepository;
import com.online.exam.repository.QuizAttemptRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ExamBuilderService {

    /** Question pictures keep their aspect; the longer side is capped here. */
    private static final int IMAGE_MAX_SIDE = 1600;

    /* Every attempt stores a copy of its exam, so an exam has a size limit. */
    static final int MAX_QUESTIONS = 500;
    static final int MAX_CHOICES = 20;
    static final int MAX_TEXT = 10_000;
    static final int MAX_CHOICE_TEXT = 2_000;

    private final QuestionRepository questions;
    private final ChoiceRepository choices;
    private final LectureItemRepository items;
    private final QuizAttemptRepository attempts;
    private final ImageSanitizer sanitizer;

    @PersistenceContext
    private EntityManager em;

    public ExamBuilderService(QuestionRepository questions, ChoiceRepository choices, LectureItemRepository items,
                              QuizAttemptRepository attempts, ImageSanitizer sanitizer) {
        this.questions = questions;
        this.choices = choices;
        this.items = items;
        this.attempts = attempts;
        this.sanitizer = sanitizer;
    }

    @Transactional(readOnly = true)
    public List<QuestionDto> listQuestions(UUID examItemId) {
        List<Question> qs = questions.findByExamItemIdOrderBySortOrderAsc(examItemId);
        if (qs.isEmpty()) return List.of();
        Map<UUID, List<Choice>> byQuestion = choices
                .findByQuestionIdInOrderBySortOrderAsc(qs.stream().map(Question::getId).toList())
                .stream().collect(Collectors.groupingBy(Choice::getQuestionId));
        return qs.stream().map(q -> toDto(q, byQuestion.getOrDefault(q.getId(), List.of()))).toList();
    }

    @Transactional
    public QuestionDto create(UUID examItemId, QuestionRequest req) {
        requireExamItem(examItemId);
        validate(req);
        Question q = new Question();
        q.setExamItemId(examItemId);
        q.setText(textOf(req));
        q.setPoints(pointsOf(req));
        lockOrder(examItemId);
        if (questions.countByExamItemId(examItemId) >= MAX_QUESTIONS) {
            throw BusinessRuleException.invalid("وصل الامتحان إلى الحد الأقصى من الأسئلة (" + MAX_QUESTIONS + " سؤال)");
        }
        q.setSortOrder(questions.maxSortOrder(examItemId) + 1);
        questions.save(q);
        List<Choice> saved = applyChoices(q.getId(), List.of(), req.choices());
        return toDto(q, saved);
    }

    /**
     * Choices are edited IN PLACE: a choice the edit keeps keeps its id. Only
     * the choices the edit dropped are deleted. Attempts already started are
     * not affected at all: they run on their own snapshot (V34).
     * <p>
     * Two people editing one question: the second save is refused (409) instead
     * of silently undoing the first. The version moves on every edit, one that
     * touched only the choices included.
     */
    @Transactional
    public QuestionDto update(UUID questionId, QuestionRequest req) {
        validate(req);
        UUID examItemId = examOf(questionId);
        lockOrder(examItemId); // as in delete: see the check below
        Question q = lock(questionId);
        requireVersion(q, req.version());
        if (textOf(req).isEmpty() && q.getImageUpdatedAt() == null && isLastAskable(q)) {
            throw BusinessRuleException.invalid("هذا آخر سؤال في امتحان منشور. اكتب نص السؤال أو أضف صورته أولًا");
        }
        em.lock(q, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
        q.setText(textOf(req));
        q.setPoints(pointsOf(req));
        questions.save(q);
        List<Choice> saved = applyChoices(questionId,
                choices.findByQuestionIdOrderBySortOrderAsc(questionId), req.choices());
        em.flush(); // the version sent back is the one the next edit has to match
        return toDto(q, saved);
    }

    /**
     * Students' saved answers are kept (quiz_answer no longer references the
     * question, V34): attempts that used it still grade and review from their
     * snapshot. A published exam keeps at least one question students can be
     * asked: unpublish it before removing the last one.
     */
    @Transactional
    public void delete(UUID questionId) {
        UUID examItemId = examOf(questionId);
        lockOrder(examItemId); // two deletes at once must not both see "one more left"
        Question q = lock(questionId);
        if (isLastAskable(q)) {
            throw new BusinessRuleException("لا يمكن حذف آخر سؤال في امتحان منشور. ألغِ نشر الامتحان أولًا");
        }
        keepImageForAttempts(q);
        questions.delete(q); // choices cascade via DB FK
    }

    /** The only question students can be asked in a published exam: it stays, an exam without one is never published. */
    private boolean isLastAskable(Question q) {
        return q.isAskable() && isPublished(q.getExamItemId())
                && questions.findByExamItemIdOrderBySortOrderAsc(q.getExamItemId()).stream()
                    .noneMatch(o -> !o.getId().equals(q.getId()) && o.isAskable());
    }

    private static void requireVersion(Question q, Long version) {
        if (version != null && !version.equals(q.getVersion())) {
            throw new BusinessRuleException("تم تعديل هذا السؤال من مكان آخر بعد أن فتحته. أغلق النافذة وافتحه من جديد لترى آخر نسخة");
        }
    }

    /** The list must be exactly the exam's current questions, else 409 (refresh the page). */
    @Transactional
    public List<QuestionDto> reorder(UUID examItemId, List<UUID> orderedIds) {
        lockOrder(examItemId);
        Map<UUID, Question> byId = questions.findByExamItemIdOrderBySortOrderAsc(examItemId)
                .stream().collect(Collectors.toMap(Question::getId, q -> q));
        com.online.catalog.item.ItemService.requireSameSet(byId.keySet(), orderedIds);
        int order = 0;
        for (UUID id : orderedIds) {
            Question q = byId.get(id);
            q.setSortOrder(order++);
            questions.save(q);
        }
        return listQuestions(examItemId);
    }

    /** Serializes creates / reorders of one exam's questions (no two take the same sort order). */
    private void lockOrder(UUID examItemId) {
        em.createNativeQuery("select pg_advisory_xact_lock(hashtext(:k))")
                .setParameter("k", "exam-questions:" + examItemId).getResultList();
    }

    /* ── Question image: sanitized JPEG bytes in question.image ── */

    /** {@code version}: as in {@link #update}; null = not checked. */
    @Transactional
    public QuestionDto setImage(UUID questionId, MultipartFile file, Long version) {
        if (!questions.existsById(questionId)) throw new ResourceNotFoundException("السؤال غير موجود");
        byte[] jpeg = sanitizer.toJpegWithin(file, IMAGE_MAX_SIDE);
        Question q = lock(questionId);
        requireVersion(q, version);
        keepImageForAttempts(q);
        questions.setImage(questionId, jpeg, "image/jpeg", Instant.now());
        return reload(questionId);
    }

    @Transactional
    public QuestionDto removeImage(UUID questionId) {
        Question q = lock(questionId);
        if (q.getText() == null || q.getText().isBlank()) {
            throw BusinessRuleException.invalid("هذا السؤال بلا نص. اكتب نص السؤال أولًا ثم احذف الصورة");
        }
        keepImageForAttempts(q);
        questions.clearImage(questionId);
        return reload(questionId);
    }

    /**
     * Attempts store the picture's version, not the picture (V34). Before it is
     * replaced or deleted it is put aside for them (V47), unless no student can
     * have had it: a draft nobody ever started.
     */
    private void keepImageForAttempts(Question q) {
        if (q.getImageUpdatedAt() == null) return;
        if (!isPublished(q.getExamItemId()) && !attempts.existsByExamItemId(q.getExamItemId())) return;
        questions.keepOldImage(q.getId(), q.getImageUpdatedAt().toEpochMilli());
    }

    private boolean isPublished(UUID examItemId) {
        return items.findById(examItemId).map(LectureItem::isPublished).orElse(false);
    }

    /** version: epoch ms, as in {@link QuestionDto#image_version()}. */
    public record Image(byte[] bytes, String contentType, long version) {}

    /**
     * {@code version} asks for the picture as an attempt knew it: the one put
     * aside when it is no longer the question's. Otherwise the current one.
     * Staff with read:exams see any picture; a student only those of an exam
     * they have an attempt on (any status), which is the only time a page of
     * theirs shows one. Everything else is a plain 404 (no hint that the
     * question exists).
     */
    @Transactional(readOnly = true)
    public Image image(UUID questionId, Long version, UUID userId, boolean staff) {
        Question q = questions.findById(questionId).orElse(null);
        Long current = q == null || q.getImageUpdatedAt() == null ? null : q.getImageUpdatedAt().toEpochMilli();
        if (version != null && !version.equals(current)) {
            var old = questions.findOldImage(questionId, version).orElse(null);
            if (old != null) {
                requireMaySee(userId, staff, old.getExamItemId());
                return new Image(old.getImage(), typeOr(old.getImageType()), version);
            }
        }
        if (current == null) throw noImage();
        requireMaySee(userId, staff, q.getExamItemId());
        Object bytes = em.createNativeQuery("select image from question where id = :id")
                .setParameter("id", questionId)
                .getSingleResult();
        if (!(bytes instanceof byte[] b) || b.length == 0) throw noImage();
        return new Image(b, typeOr(q.getImageType()), current);
    }

    private void requireMaySee(UUID userId, boolean staff, UUID examItemId) {
        if (staff || (userId != null && attempts.countByUserIdAndExamItemId(userId, examItemId) > 0)) return;
        throw noImage();
    }

    private static ResourceNotFoundException noImage() {
        return new ResourceNotFoundException("الصورة غير موجودة");
    }

    private static String typeOr(String type) {
        return type != null ? type : "image/jpeg";
    }

    private QuestionDto reload(UUID questionId) {
        Question q = load(questionId);
        return toDto(q, choices.findByQuestionIdOrderBySortOrderAsc(questionId));
    }

    private Question load(UUID questionId) {
        return questions.findById(questionId)
                .orElseThrow(() -> new ResourceNotFoundException("السؤال غير موجود"));
    }

    private UUID examOf(UUID questionId) {
        return questions.findExamItemId(questionId)
                .orElseThrow(() -> new ResourceNotFoundException("السؤال غير موجود"));
    }

    /** Loaded with its row locked: edits, picture changes and deletes of one question take turns. */
    private Question lock(UUID questionId) {
        Question q = em.find(Question.class, questionId, LockModeType.PESSIMISTIC_WRITE);
        if (q == null) throw new ResourceNotFoundException("السؤال غير موجود");
        return q;
    }

    private void requireExamItem(UUID examItemId) {
        LectureItem item = items.findById(examItemId)
                .orElseThrow(() -> new ResourceNotFoundException("العنصر غير موجود"));
        if (!"exam".equals(item.getType())) {
            throw new BusinessRuleException("هذا العنصر ليس امتحاناً");
        }
    }

    private static String textOf(QuestionRequest req) {
        return req.text() == null ? "" : req.text().strip();
    }

    private static int pointsOf(QuestionRequest req) {
        return req.points() == null ? 1 : req.points();
    }

    private void validate(QuestionRequest req) {
        if (req.points() != null && (req.points() < 1 || req.points() > 100)) {
            throw new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY, "درجة السؤال يجب أن تكون من 1 إلى 100");
        }
        if (textOf(req).length() > MAX_TEXT) {
            throw BusinessRuleException.invalid("نص السؤال طويل جدًا (" + MAX_TEXT + " حرف كحد أقصى)");
        }
        List<ChoiceInput> cs = req.choices();
        if (cs == null || cs.size() < 2) {
            throw BusinessRuleException.invalid("السؤال يحتاج اختيارين على الأقل");
        }
        if (cs.size() > MAX_CHOICES) {
            throw BusinessRuleException.invalid("عدد الاختيارات أكبر من المسموح (" + MAX_CHOICES + " كحد أقصى)");
        }
        if (cs.stream().anyMatch(c -> c == null || c.text() == null || c.text().isBlank())) {
            throw new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY, "نص الاختيار مطلوب");
        }
        if (cs.stream().anyMatch(c -> c.text().length() > MAX_CHOICE_TEXT)) {
            throw BusinessRuleException.invalid("نص أحد الاختيارات طويل جدًا (" + MAX_CHOICE_TEXT + " حرف كحد أقصى)");
        }
        if (cs.stream().noneMatch(ChoiceInput::is_correct)) {
            throw BusinessRuleException.invalid("حدّد الإجابة الصحيحة");
        }
    }

    /** Writes the merge of {@code inputs} onto the question's current choices; returns them in order. */
    private List<Choice> applyChoices(UUID questionId, List<Choice> existing, List<ChoiceInput> inputs) {
        ChoiceMerge merge = mergeChoices(questionId, existing, inputs);
        choices.deleteAll(merge.removed());
        choices.saveAll(merge.kept());
        choices.saveAll(merge.added());
        return choices.findByQuestionIdOrderBySortOrderAsc(questionId);
    }

    /** What an edit does to a question's choices. */
    record ChoiceMerge(List<Choice> kept, List<Choice> added, List<Choice> removed) {}

    /**
     * Matches the edited rows to the question's current choices by id. A row
     * whose id is one of them updates that choice in place (text, correct,
     * order); a row without an id, with an id that isn't this question's, or
     * with one an earlier row already took becomes a new choice. Current
     * choices no row points at are removed. Sort order follows the rows.
     */
    static ChoiceMerge mergeChoices(UUID questionId, List<Choice> existing, List<ChoiceInput> inputs) {
        Map<UUID, Choice> current = new LinkedHashMap<>();
        existing.forEach(c -> current.put(c.getId(), c));
        List<Choice> kept = new ArrayList<>();
        List<Choice> added = new ArrayList<>();
        int order = 0;
        for (ChoiceInput in : inputs) {
            Choice c = in.id() == null ? null : current.remove(in.id());
            if (c != null) {
                kept.add(c);
            } else {
                c = new Choice();
                c.setQuestionId(questionId);
                added.add(c);
            }
            c.setText(in.text().strip());
            c.setCorrect(in.is_correct());
            c.setSortOrder(order++);
        }
        return new ChoiceMerge(kept, added, new ArrayList<>(current.values()));
    }

    private QuestionDto toDto(Question q, List<Choice> cs) {
        List<ChoiceDto> choiceDtos = cs.stream()
                .map(c -> new ChoiceDto(c.getId(), c.getText(), c.isCorrect(), c.getSortOrder()))
                .toList();
        return new QuestionDto(q.getId(), q.getText() == null ? "" : q.getText(), q.getPoints(), q.getSortOrder(),
                q.getImageUpdatedAt() != null,
                q.getImageUpdatedAt() == null ? null : q.getImageUpdatedAt().toEpochMilli(),
                choiceDtos, q.getVersion());
    }
}

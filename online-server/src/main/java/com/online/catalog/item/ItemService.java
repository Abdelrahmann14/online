package com.online.catalog.item;

import com.online.catalog.item.ItemDtos.CreateItem;
import com.online.catalog.item.ItemDtos.ExamDto;
import com.online.catalog.item.ItemDtos.ExamInput;
import com.online.catalog.item.ItemDtos.ItemDto;
import com.online.catalog.item.ItemDtos.UpdateItem;
import com.online.catalog.item.ItemDtos.VideoDto;
import com.online.catalog.item.ItemDtos.VideoInput;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import org.springframework.http.HttpStatus;
import com.online.common.exception.ResourceNotFoundException;
import com.online.exam.entity.Question;
import com.online.exam.repository.QuestionRepository;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ItemService {

    /** A day: longer is a typing mistake, and an exam without a limit has no duration at all. */
    private static final int MAX_MINUTES = 24 * 60;

    private final LectureItemRepository items;
    private final VideoRepository videos;
    private final ExamRepository exams;
    private final LectureRepository lectures;
    private final QuestionRepository questions;
    private final NamedParameterJdbcTemplate jdbc;

    public ItemService(LectureItemRepository items, VideoRepository videos, ExamRepository exams,
                       LectureRepository lectures, QuestionRepository questions, NamedParameterJdbcTemplate jdbc) {
        this.items = items;
        this.videos = videos;
        this.exams = exams;
        this.lectures = lectures;
        this.questions = questions;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public List<ItemDto> listByLecture(UUID lectureId) {
        List<LectureItem> rows = items.findByLectureIdOrderBySortOrderAsc(lectureId);
        if (rows.isEmpty() && !lectures.existsById(lectureId)) throw new ResourceNotFoundException("المحاضرة غير موجودة");
        List<UUID> ids = rows.stream().map(LectureItem::getId).toList();
        Map<UUID, Video> videoMap = ids.isEmpty() ? Map.of()
                : videos.findByLectureItemIdIn(ids).stream().collect(Collectors.toMap(Video::getLectureItemId, Function.identity()));
        Map<UUID, Exam> examMap = ids.isEmpty() ? Map.of()
                : exams.findByLectureItemIdIn(ids).stream().collect(Collectors.toMap(Exam::getLectureItemId, Function.identity()));
        Map<UUID, Long> questionCounts = questionCounts(ids);
        return rows.stream().map(i -> toDto(i, videoMap.get(i.getId()), examMap.get(i.getId()),
                questionCounts.getOrDefault(i.getId(), 0L))).toList();
    }

    private Map<UUID, Long> questionCounts(List<UUID> itemIds) {
        Map<UUID, Long> out = new java.util.HashMap<>();
        if (itemIds.isEmpty()) return out;
        jdbc.query("select exam_item_id, count(*) as n from question where exam_item_id in (:ids) "
                        + "and (image_updated_at is not null or coalesce(text, '') ~ '\\S') group by exam_item_id",
                new MapSqlParameterSource("ids", itemIds),
                rs -> { out.put(rs.getObject("exam_item_id", UUID.class), rs.getLong("n")); });
        return out;
    }

    @Transactional
    public ItemDto create(UUID lectureId, CreateItem req) {
        if (!lectures.existsById(lectureId)) {
            throw new ResourceNotFoundException("المحاضرة غير موجودة");
        }
        lockOrder("lecture-items:" + lectureId);
        LectureItem item = new LectureItem();
        item.setLectureId(lectureId);
        item.setType(req.type());
        item.setSortOrder(items.maxSortOrder(lectureId) + 1);
        // A new exam is always a draft: it has no questions yet, and an exam
        // can only be published with at least one. A video is published right
        // away unless the teacher asked for a draft.
        boolean publish = "video".equals(req.type()) && !Boolean.FALSE.equals(req.published());
        item.setPublishedAt(publish ? Instant.now() : null);
        items.save(item);

        if ("video".equals(req.type())) {
            VideoInput in = req.video();
            if (in == null || in.title() == null || in.title().isBlank()
                    || in.external_ref() == null || in.external_ref().isBlank()) {
                throw BusinessRuleException.invalid("عنوان الفيديو ومعرّف يوتيوب مطلوبان");
            }
            Video v = new Video();
            v.setLectureItemId(item.getId());
            applyVideo(v, in);
            videos.save(v);
        } else {
            ExamInput in = req.exam();
            if (in == null || in.name() == null || in.name().isBlank()) {
                throw BusinessRuleException.invalid("اسم الامتحان مطلوب");
            }
            Exam e = new Exam();
            e.setLectureItemId(item.getId());
            applyExam(e, in);
            exams.save(e);
        }
        return get(item.getId());
    }

    @Transactional
    public ItemDto update(UUID itemId, UpdateItem req) {
        LectureItem item = items.findById(itemId)
                .orElseThrow(() -> new ResourceNotFoundException("العنصر غير موجود"));
        if ("video".equals(item.getType())) {
            Video v = videos.findById(itemId).orElseThrow(() -> new ResourceNotFoundException("الفيديو غير موجود"));
            if (req.video() != null) {
                applyVideo(v, req.video());
                v.setUpdatedAt(Instant.now());
                videos.save(v);
            }
        } else {
            Exam e = exams.findById(itemId).orElseThrow(() -> new ResourceNotFoundException("الامتحان غير موجود"));
            if (req.exam() != null) {
                applyExam(e, req.exam());
                e.setUpdatedAt(Instant.now());
                exams.save(e);
            }
        }
        return get(itemId);
    }

    /**
     * Publish / unpublish. An exam needs at least one question to be published.
     * Publishing (again) stamps published_at = now: that is when the student
     * bell and the device push announce it. Unpublishing hides it from
     * students at once; what they already did with it is kept.
     */
    @Transactional
    public ItemDto setPublished(UUID itemId, boolean published) {
        LectureItem item = items.findById(itemId)
                .orElseThrow(() -> new ResourceNotFoundException("العنصر غير موجود"));
        if (published == item.isPublished()) return get(itemId);
        if (published) {
            // The lock deleting and editing questions takes too: the last one
            // cannot go while the exam is being published.
            if ("exam".equals(item.getType())) lockOrder("exam-questions:" + itemId);
            requirePublishable(item.getType(), askableQuestions(itemId));
            item.setPublishedAt(Instant.now());
        } else {
            item.setPublishedAt(null);
        }
        items.save(item);
        return get(itemId);
    }

    /** Questions students can be asked: one saved without text whose picture never arrived is not. */
    private long askableQuestions(UUID examItemId) {
        return questions.findByExamItemIdOrderBySortOrderAsc(examItemId).stream().filter(Question::isAskable).count();
    }

    /** An exam with no questions cannot be published. */
    static void requirePublishable(String type, long questionCount) {
        if ("exam".equals(type) && questionCount < 1) {
            throw BusinessRuleException.invalid("لا يمكن نشر امتحان بدون أسئلة. أضف سؤالًا واحدًا على الأقل ثم انشره");
        }
    }

    /**
     * Refused (409) once any student did anything with the item (attempts,
     * answers, views, completions, notes, questions to staff): deleting would
     * wipe their work. The teacher unpublishes it instead.
     */
    @Transactional
    public void delete(UUID itemId) {
        // Whatever a student does with it at this moment is either seen below or waits and finds no item.
        jdbc.queryForList("select id from lecture_item where id = :i for update", new MapSqlParameterSource("i", itemId));
        LectureItem item = items.findById(itemId)
                .orElseThrow(() -> new ResourceNotFoundException("العنصر غير موجود"));
        if (hasStudentData(itemId)) {
            throw new BusinessRuleException(HttpStatus.CONFLICT, "exam".equals(item.getType())
                    ? "لا يمكن حذف امتحان دخله طلاب. ألغِ نشره بدلًا من حذفه لإخفائه عن الطلاب مع الاحتفاظ بنتائجهم"
                    : "لا يمكن حذف فيديو شاهده طلاب أو كتبوا عليه ملاحظات أو أسئلة. ألغِ نشره بدلًا من حذفه");
        }
        items.delete(item); // video/exam rows cascade via DB FK
    }

    private boolean hasStudentData(UUID itemId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists (select 1 from quiz_attempt where exam_item_id = :i)
                    or exists (select 1 from video_view where video_item_id = :i)
                    or exists (select 1 from video_completion where video_item_id = :i)
                    or exists (select 1 from video_note where video_item_id = :i)
                    or exists (select 1 from video_comment where video_item_id = :i)""",
                new MapSqlParameterSource("i", itemId), Boolean.class));
    }

    /**
     * The list must be exactly the lecture's current items (each once): a
     * missing, partial or stale list would leave duplicate sort orders, so it
     * is refused (409) and the page refreshes.
     */
    @Transactional
    public List<ItemDto> reorder(UUID lectureId, List<UUID> orderedIds) {
        lockOrder("lecture-items:" + lectureId);
        List<LectureItem> rows = items.findByLectureIdOrderBySortOrderAsc(lectureId);
        Map<UUID, LectureItem> byId = rows.stream().collect(Collectors.toMap(LectureItem::getId, Function.identity()));
        requireSameSet(byId.keySet(), orderedIds);
        int order = 0;
        for (UUID id : orderedIds) {
            LectureItem it = byId.get(id);
            it.setSortOrder(order++);
            items.save(it);
        }
        return listByLecture(lectureId);
    }

    /** 409 unless {@code ordered} holds every current id exactly once and nothing else. */
    public static void requireSameSet(java.util.Set<UUID> current, List<UUID> ordered) {
        if (ordered == null || ordered.size() != current.size()
                || !current.equals(new java.util.HashSet<>(ordered))) {
            throw new BusinessRuleException(HttpStatus.CONFLICT,
                    "قائمة الترتيب لا تطابق المحتوى الحالي. حدّث الصفحة وحاول من جديد");
        }
    }

    /** Serializes creates / reorders of one list, so two never take the same next sort order. */
    private void lockOrder(String key) {
        jdbc.query("select pg_advisory_xact_lock(hashtext(:k))", new MapSqlParameterSource("k", key), rs -> {});
    }

    @Transactional(readOnly = true)
    public ItemDto get(UUID itemId) {
        LectureItem item = items.findById(itemId)
                .orElseThrow(() -> new ResourceNotFoundException("العنصر غير موجود"));
        Video v = "video".equals(item.getType()) ? videos.findById(itemId).orElse(null) : null;
        Exam e = "exam".equals(item.getType()) ? exams.findById(itemId).orElse(null) : null;
        return toDto(item, v, e, e == null ? 0 : askableQuestions(itemId));
    }

    private void applyVideo(Video v, VideoInput in) {
        if (in.title() == null || in.title().isBlank()) {
            throw new com.online.common.exception.FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "video.title", "عنوان الفيديو مطلوب");
        }
        if (in.title().strip().length() > 190) {
            throw new com.online.common.exception.FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "video.title", "عنوان الفيديو طويل جداً (190 حرفاً كحد أقصى)");
        }
        if (in.duration_seconds() != null && in.duration_seconds() < 0) {
            throw new com.online.common.exception.FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "video.duration_seconds", "مدة الفيديو لا تكون سالبة");
        }
        // YouTube only: the client sends the 11-char videoId pulled from the link.
        if (in.external_ref() == null || !in.external_ref().matches("[A-Za-z0-9_-]{11}")) {
            throw new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY, "الصق رابط فيديو يوتيوب صحيح");
        }
        if (in.max_views() != null && in.max_views() < 1) {
            throw new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY, "عدد المشاهدات يجب أن يكون 1 على الأقل");
        }
        v.setTitle(in.title().strip());
        v.setDescription(in.description() == null || in.description().isBlank() ? null : in.description().strip());
        v.setExternalRef(in.external_ref());
        v.setDurationSeconds(in.duration_seconds());
        v.setMaxViews(in.max_views());
    }

    private void applyExam(Exam e, ExamInput in) {
        java.util.Map<String, String> errors = new java.util.LinkedHashMap<>();
        if (in.name() == null || in.name().isBlank()) errors.put("exam.name", "اسم الامتحان مطلوب");
        else if (in.name().strip().length() > 190) errors.put("exam.name", "اسم الامتحان طويل جداً (190 حرفاً كحد أقصى)");
        if (in.pass_percentage() != null && (in.pass_percentage() < 0 || in.pass_percentage() > 100)) {
            errors.put("exam.pass_percentage", "نسبة النجاح يجب أن تكون من 0 إلى 100");
        }
        if (in.duration_minutes() != null && in.duration_minutes() < 0) {
            errors.put("exam.duration_minutes", "مدة الامتحان لا تكون سالبة (0 = بدون وقت محدد)");
        } else if (in.duration_minutes() != null && in.duration_minutes() > MAX_MINUTES) {
            errors.put("exam.duration_minutes", "أقصى مدة " + MAX_MINUTES + " دقيقة (يوم كامل). اترك الخانة فارغة لامتحان بدون وقت محدد");
        }
        if (in.max_attempts() != null && in.max_attempts() < 1) {
            errors.put("exam.max_attempts", "عدد المحاولات يجب أن يكون 1 على الأقل");
        }
        // Omitted on update = keep the current one, as with result_mode.
        String answersMode = in.answers_mode() == null || in.answers_mode().isBlank() ? e.getAnswersMode() : in.answers_mode();
        if (!List.of("each_attempt", "last_attempt").contains(answersMode)) {
            errors.put("exam.answers_mode", "موعد ظهور الإجابات الصحيحة غير صالح");
        } else if ("last_attempt".equals(answersMode) && in.max_attempts() == null) {
            errors.put("exam.answers_mode", "حدد عدد المحاولات أولًا لتظهر الإجابات الصحيحة بعد آخر محاولة");
        }
        // A newly chosen result time must not be in the past (a minute of slack
        // for the round trip); keeping an exam's existing time is always fine.
        if (in.result_at() != null && !in.result_at().equals(e.getResultAt())
                && in.result_at().isBefore(Instant.now().minusSeconds(60))) {
            errors.put("exam.result_at", "موعد ظهور النتيجة يجب أن يكون في المستقبل");
        }
        if (!errors.isEmpty()) {
            throw new com.online.common.exception.FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, errors);
        }
        e.setName(in.name().strip());
        e.setDurationMinutes(in.duration_minutes() == null ? 0 : in.duration_minutes());
        e.setPassPercentage(in.pass_percentage() == null ? 50 : in.pass_percentage());
        e.setMaxAttempts(in.max_attempts());
        e.setAnswersMode(answersMode);

        // Result visibility: omitted on update = keep the current mode.
        boolean keepMode = in.result_mode() == null || in.result_mode().isBlank();
        String mode = keepMode ? e.getResultMode() : in.result_mode();
        if (!List.of("on_submit", "at_time", "hidden").contains(mode)) {
            throw new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY, "طريقة ظهور النتيجة غير صالحة");
        }
        java.time.Instant resultAt = in.result_at() != null ? in.result_at() : (keepMode ? e.getResultAt() : null);
        if ("at_time".equals(mode) && resultAt == null) {
            throw new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY, "حدّد موعد ظهور النتيجة");
        }
        e.setResultMode(mode);
        e.setResultAt("at_time".equals(mode) ? resultAt : null);
    }

    private ItemDto toDto(LectureItem item, Video v, Exam e, long questionCount) {
        VideoDto video = v == null ? null
                : new VideoDto(v.getTitle(), v.getDescription(), v.getExternalRef(), v.getDurationSeconds(), v.getMaxViews());
        ExamDto exam = e == null ? null
                : new ExamDto(e.getName(), e.getDurationMinutes(), e.getPassPercentage(), e.getMaxAttempts(),
                        e.getResultMode(), e.getResultAt(), e.getAnswersMode());
        return new ItemDto(item.getId(), item.getType(), item.getSortOrder(), video, exam,
                item.isPublished(), item.getPublishedAt(), questionCount);
    }
}

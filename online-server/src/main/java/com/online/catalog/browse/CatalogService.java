package com.online.catalog.browse;

import com.online.catalog.browse.CatalogDtos.CatalogCourse;
import com.online.catalog.browse.CatalogDtos.CatalogCourseDetail;
import com.online.catalog.browse.CatalogDtos.CatalogItem;
import com.online.catalog.browse.CatalogDtos.CatalogLecture;
import com.online.catalog.browse.CatalogDtos.CatalogLectureContent;
import com.online.catalog.browse.CatalogDtos.CatalogMaterial;
import com.online.catalog.browse.CatalogDtos.PublicCourse;
import com.online.catalog.browse.CatalogDtos.PublicGrade;
import com.online.catalog.browse.CatalogDtos.PublicLatestLecture;
import com.online.catalog.browse.CatalogDtos.PublicOverview;
import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.catalog.item.Exam;
import com.online.catalog.item.ExamRepository;
import com.online.catalog.item.ItemSequence;
import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.catalog.item.Video;
import com.online.catalog.item.VideoRepository;
import com.online.catalog.lecture.Lecture;
import com.online.catalog.lecture.LectureRepository;
import com.online.catalog.material.Material;
import com.online.catalog.material.MaterialRepository;
import com.online.common.exception.ResourceNotFoundException;
import com.online.catalog.browse.CatalogDtos.MyLecture;
import com.online.enrollment.Enrollment;
import com.online.enrollment.EnrollmentRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.exam.entity.QuizAttempt;
import com.online.exam.repository.QuizAttemptRepository;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Read-only student browse: active content only, with locked state derived
 *  from enrollment. First item of a lecture is a free preview. */
@Service
public class CatalogService {

    private final GradeRepository grades;
    private final CourseRepository courses;
    private final LectureRepository lectures;
    private final LectureItemRepository items;
    private final VideoRepository videos;
    private final ExamRepository exams;
    private final MaterialRepository materials;
    private final EnrollmentRepository enrollments;
    private final UserRepository users;
    private final QuizAttemptRepository quizAttempts;

    public CatalogService(GradeRepository grades, CourseRepository courses, LectureRepository lectures,
                          LectureItemRepository items, VideoRepository videos, ExamRepository exams,
                          MaterialRepository materials, EnrollmentRepository enrollments, UserRepository users,
                          QuizAttemptRepository quizAttempts) {
        this.grades = grades;
        this.courses = courses;
        this.lectures = lectures;
        this.items = items;
        this.videos = videos;
        this.exams = exams;
        this.materials = materials;
        this.enrollments = enrollments;
        this.users = users;
        this.quizAttempts = quizAttempts;
    }

    @Transactional(readOnly = true)
    public List<Grade> activeGrades() {
        return grades.findByActiveTrueOrderBySortOrderAsc();
    }

    /* ── Grade scoping: a student only sees (and can buy) their own grade's
       content. Staff (read:courses) may browse every grade. Lectures the
       student already owns stay open even after they change grade. ── */

    /** The student's own grade courses ("الكورسات"). Empty when no grade is set. */
    @Transactional(readOnly = true)
    public List<CatalogCourse> myCourses(UUID userId) {
        UUID gradeId = users.findById(userId).map(AppUser::getGradeId).orElse(null);
        return gradeId == null ? List.of() : coursesOf(gradeId);
    }

    @Transactional(readOnly = true)
    public List<CatalogCourse> coursesByGrade(UUID userId, boolean staff, UUID gradeId) {
        if (!staff) requireOwnGrade(userId, gradeId);
        return coursesOf(gradeId);
    }

    private List<CatalogCourse> coursesOf(UUID gradeId) {
        Grade grade = grades.findById(gradeId).orElseThrow(() -> new ResourceNotFoundException("الصف غير موجود"));
        List<Course> rows = courses.findByGradeIdAndStatusOrderByCreatedAtDesc(gradeId, "active");
        List<UUID> ids = rows.stream().map(Course::getId).toList();
        Map<UUID, Object[]> stats = ids.isEmpty() ? Map.of()
                : lectures.activeCourseStats(ids).stream().collect(Collectors.toMap(r -> (UUID) r[0], r -> r));
        Map<UUID, Long> seconds = ids.isEmpty() ? Map.of()
                : lectures.courseVideoSeconds(ids).stream().collect(Collectors.toMap(r -> (UUID) r[0], r -> ((Number) r[1]).longValue()));
        return rows.stream().map(c -> {
            Object[] s = stats.get(c.getId());
            return new CatalogCourse(c.getId(), c.getName(), grade.getLabelAr(),
                    s == null ? 0L : ((Number) s[1]).longValue(), c.getDescription(), version(c),
                    seconds.getOrDefault(c.getId(), 0L), s == null ? BigDecimal.ZERO : (BigDecimal) s[2],
                    c.getType());
        }).toList();
    }

    @Transactional(readOnly = true)
    public CatalogCourseDetail courseDetail(UUID userId, boolean staff, UUID courseId) {
        Course c = courses.findById(courseId)
                .filter(x -> "active".equals(x.getStatus())) // inactive courses are not browsable by URL
                .orElseThrow(() -> new ResourceNotFoundException("الكورس غير موجود"));
        if (!staff) requireOwnGrade(userId, c.getGradeId());
        String gradeLabel = grades.findById(c.getGradeId()).map(Grade::getLabelAr).orElse(null);
        List<Lecture> rows = lectures.findByCourseIdAndStatusOrderByCreatedAtAsc(courseId, "active");
        List<UUID> ids = rows.stream().map(Lecture::getId).toList();
        Map<UUID, Long> counts = itemCounts(ids);
        Map<UUID, Map<String, Long>> types = typeCounts(ids);
        Map<UUID, Long> seconds = ids.isEmpty() ? Map.of()
                : lectures.lectureVideoSeconds(ids).stream().collect(Collectors.toMap(r -> (UUID) r[0], r -> ((Number) r[1]).longValue()));
        Set<UUID> owned = enrollments.findByUserIdAndStatus(userId, "active").stream()
                .map(Enrollment::getLectureId).collect(Collectors.toSet());
        List<CatalogLecture> ls = rows.stream()
                .map(l -> {
                    Map<String, Long> n = types.getOrDefault(l.getId(), Map.of());
                    return new CatalogLecture(l.getId(), l.getName(), l.getDescription(), l.getPrice(),
                            counts.getOrDefault(l.getId(), 0L),
                            n.getOrDefault("video", 0L), n.getOrDefault("exam", 0L),
                            seconds.getOrDefault(l.getId(), 0L), owned.contains(l.getId()));
                })
                .toList();
        long totalSeconds = ls.stream().mapToLong(CatalogLecture::total_seconds).sum();
        BigDecimal totalPrice = rows.stream().map(Lecture::getPrice).filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new CatalogCourseDetail(c.getId(), c.getName(), gradeLabel, c.getDescription(), version(c),
                totalSeconds, totalPrice, ls, c.getType());
    }

    @Transactional(readOnly = true)
    public CatalogLectureContent lectureContent(UUID userId, boolean staff, UUID lectureId) {
        Lecture l = lectures.findById(lectureId).orElseThrow(() -> new ResourceNotFoundException("المحاضرة غير موجودة"));
        boolean enrolled = enrollments.existsByUserIdAndLectureIdAndStatus(userId, lectureId, "active");
        // A lecture's content page opens only after it was bought (code, offer,
        // free "buy" or manual grant). No free preview, no staff shortcut.
        if (!enrolled) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "اشترِ الحصة أولًا لفتح محتواها");
        }

        // Students see published items only; drafts are invisible.
        List<LectureItem> itemRows = items.findByLectureIdAndPublishedAtIsNotNullOrderBySortOrderAsc(lectureId);
        List<UUID> ids = itemRows.stream().map(LectureItem::getId).toList();
        Map<UUID, Video> videoMap = ids.isEmpty() ? Map.of()
                : videos.findByLectureItemIdIn(ids).stream().collect(Collectors.toMap(Video::getLectureItemId, Function.identity()));
        Map<UUID, Exam> examMap = ids.isEmpty() ? Map.of()
                : exams.findByLectureItemIdIn(ids).stream().collect(Collectors.toMap(Exam::getLectureItemId, Function.identity()));

        // The student's progress over the whole lecture in three queries, not a few per item.
        Map<UUID, Long> viewCounts = new HashMap<>();
        Set<UUID> completed = new HashSet<>();
        Map<UUID, List<QuizAttempt>> attemptsByExam = new HashMap<>();
        if (!ids.isEmpty()) {
            for (Object[] r : items.viewCounts(userId, ids)) viewCounts.put((UUID) r[0], ((Number) r[1]).longValue());
            completed.addAll(items.completedIds(userId, ids));
            for (QuizAttempt a : quizAttempts.findByUserIdAndExamItemIdIn(userId, ids)) {
                attemptsByExam.computeIfAbsent(a.getExamItemId(), k -> new ArrayList<>()).add(a);
            }
        }
        Set<UUID> taken = attemptsByExam.entrySet().stream()
                .filter(en -> en.getValue().stream().anyMatch(a -> ItemSequence.TAKEN.contains(a.getStatus())))
                .map(Map.Entry::getKey)
                .collect(Collectors.toSet());

        UUID firstId = itemRows.isEmpty() ? null : itemRows.get(0).getId(); // rows are sort-ordered
        // Exams are gates: everything after an exam not taken yet waits (see ItemSequence).
        Set<UUID> blockedIds = ItemSequence.blockedIds(itemRows, taken);
        java.time.Instant now = java.time.Instant.now();
        List<CatalogItem> catalogItems = itemRows.stream().map(i -> {
            boolean blocked = blockedIds.contains(i.getId());
            boolean preview = i.getId().equals(firstId); // first item is a free sample
            String title = "video".equals(i.getType())
                    ? (videoMap.get(i.getId()) != null ? videoMap.get(i.getId()).getTitle() : "فيديو")
                    : (examMap.get(i.getId()) != null ? examMap.get(i.getId()).getName() : "امتحان");
            boolean locked = !enrolled && !preview;
            if ("video".equals(i.getType())) {
                Video v = videoMap.get(i.getId());
                return new CatalogItem(i.getId(), i.getType(), title, preview, locked,
                        v != null ? v.getDurationSeconds() : null, v != null ? v.getMaxViews() : null,
                        viewCounts.getOrDefault(i.getId(), 0L),
                        null, null, null,
                        completed.contains(i.getId()), blocked);
            }
            Exam e = examMap.get(i.getId());
            List<QuizAttempt> attempts = attemptsByExam.getOrDefault(i.getId(), List.of());
            return new CatalogItem(i.getId(), i.getType(), title, preview, locked,
                    null, null, null,
                    e != null ? e.getDurationMinutes() : null, e != null ? e.getMaxAttempts() : null,
                    (long) attempts.size(),
                    // pass/fail only once the exam's results are visible to the student
                    e != null && e.resultVisibleAt(now)
                            && attempts.stream().anyMatch(a -> Boolean.TRUE.equals(a.getPassed())), blocked);
        }).toList();

        List<CatalogMaterial> catalogMaterials = materials.findByLectureIdOrderBySortOrderAsc(lectureId).stream()
                .map(m -> new CatalogMaterial(m.getId(), m.getTitle(), m.getFileType(), !enrolled))
                .toList();

        String courseName = courses.findById(l.getCourseId()).map(Course::getName).orElse(null);
        return new CatalogLectureContent(l.getId(), l.getName(), l.getPrice(), enrolled, catalogItems, catalogMaterials,
                l.getCourseId(), courseName);
    }

    /** "محاضراتي": every lecture the student owns (active enrollment), newest
     *  purchase first. Hidden/unpublished lectures stay listed: the student
     *  paid for them and lectureContent() serves them regardless of status. */
    @Transactional(readOnly = true)
    public List<MyLecture> myLectures(UUID userId) {
        List<Enrollment> rows = enrollments.findByUserIdAndStatus(userId, "active").stream()
                .sorted(Comparator.comparing(Enrollment::getCreatedAt).reversed())
                .toList();
        if (rows.isEmpty()) return List.of();
        List<UUID> lectureIds = rows.stream().map(Enrollment::getLectureId).toList();
        Map<UUID, Lecture> lectureMap = lectures.findAllById(lectureIds).stream()
                .collect(Collectors.toMap(Lecture::getId, Function.identity()));
        Map<UUID, Course> courseMap = courses.findAllById(
                        lectureMap.values().stream().map(Lecture::getCourseId).distinct().toList())
                .stream().collect(Collectors.toMap(Course::getId, Function.identity()));
        Map<UUID, String> gradeLabels = grades.findAllById(
                        courseMap.values().stream().map(Course::getGradeId).distinct().toList())
                .stream().collect(Collectors.toMap(Grade::getId, Grade::getLabelAr));
        Map<UUID, Map<String, Long>> counts = typeCounts(lectureIds);
        return rows.stream()
                .filter(e -> lectureMap.containsKey(e.getLectureId()))
                .map(e -> {
                    Lecture l = lectureMap.get(e.getLectureId());
                    Course c = courseMap.get(l.getCourseId());
                    Map<String, Long> n = counts.getOrDefault(l.getId(), Map.of());
                    return new MyLecture(l.getId(), l.getName(),
                            c != null ? c.getId() : null, c != null ? c.getName() : "",
                            c != null ? gradeLabels.get(c.getGradeId()) : null,
                            n.getOrDefault("video", 0L), n.getOrDefault("exam", 0L),
                            e.getSource(), e.getCreatedAt(), c != null ? c.getType() : "online");
                })
                .toList();
    }

    /** 403 unless the student's grade is {@code gradeId}. */
    public void requireOwnGrade(UUID userId, UUID gradeId) {
        UUID own = users.findById(userId).map(AppUser::getGradeId).orElse(null);
        if (own == null || !own.equals(gradeId)) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN,
                    "هذا المحتوى ليس لصفّك الدراسي. يمكنك تغيير صفّك من الملف الشخصي.");
        }
    }

    private static Long version(Course c) {
        return c.getImageUpdatedAt() == null ? null : c.getImageUpdatedAt().toEpochMilli();
    }

    /** How many of its newest lectures each grade shows on the landing page. */
    private static final int LATEST_LECTURES = 3;

    /** Landing-page snapshot: active grades with their active courses, and the
     *  newest few lectures as cards. No prices or content - only what a visitor may see
     *  before logging in. */
    @Transactional(readOnly = true)
    public PublicOverview publicOverview() {
        List<PublicGrade> out = activeGrades().stream().map(g -> {
            List<Course> rows = courses.findByGradeIdAndStatusOrderByCreatedAtDesc(g.getId(), "active");
            Map<UUID, Long> counts = lectureCounts(rows.stream().map(Course::getId).toList());
            List<PublicCourse> cs = rows.stream()
                    .map(c -> new PublicCourse(c.getName(), counts.getOrDefault(c.getId(), 0L)))
                    .toList();
            Map<UUID, Course> byId = rows.stream().collect(Collectors.toMap(Course::getId, Function.identity()));
            // Newest by when students first saw it, not by when the draft was made.
            List<Lecture> latest = byId.isEmpty() ? List.of()
                    : lectures.newestActive(byId.keySet(), PageRequest.of(0, LATEST_LECTURES));
            List<UUID> latestIds = latest.stream().map(Lecture::getId).toList();
            Map<UUID, Map<String, Long>> types = typeCounts(latestIds);
            Map<UUID, Long> seconds = latestIds.isEmpty() ? Map.of()
                    : lectures.lectureVideoSeconds(latestIds).stream()
                            .collect(Collectors.toMap(r -> (UUID) r[0], r -> ((Number) r[1]).longValue()));
            List<PublicLatestLecture> cards = latest.stream()
                    .map(l -> {
                        Course c = byId.get(l.getCourseId());
                        Map<String, Long> n = types.getOrDefault(l.getId(), Map.of());
                        return new PublicLatestLecture(l.getId(), l.getName(), l.getDescription(),
                                c.getId(), c.getName(), version(c),
                                n.getOrDefault("video", 0L), n.getOrDefault("exam", 0L),
                                seconds.getOrDefault(l.getId(), 0L));
                    })
                    .toList();
            return new PublicGrade(g.getLabelAr(), g.getStage(), cs, cards);
        }).toList();
        return new PublicOverview(out);
    }

    /** Active lectures per course, as the student catalog counts them (hidden/draft ones excluded). */
    private Map<UUID, Long> lectureCounts(List<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        return lectures.activeCourseStats(ids).stream()
                .collect(Collectors.toMap(r -> (UUID) r[0], r -> ((Number) r[1]).longValue()));
    }

    /** Published items per lecture, by type ("video" | "exam"). */
    private Map<UUID, Map<String, Long>> typeCounts(List<UUID> ids) {
        Map<UUID, Map<String, Long>> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        for (Object[] r : items.typeCounts(ids)) {
            out.computeIfAbsent((UUID) r[0], k -> new HashMap<>()).put((String) r[1], (Long) r[2]);
        }
        return out;
    }

    private Map<UUID, Long> itemCounts(List<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        return lectures.itemCounts(ids).stream().collect(Collectors.toMap(r -> (UUID) r[0], r -> (Long) r[1]));
    }
}

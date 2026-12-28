package com.online.catalog.course;

import com.online.catalog.course.CourseDtos.CourseDetail;
import com.online.catalog.course.CourseDtos.CourseRequest;
import com.online.catalog.course.CourseDtos.CourseSummary;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.catalog.lecture.LectureDeletion;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class CourseService {

    private final CourseRepository courses;
    private final GradeRepository grades;
    private final CourseImageRepository images;
    private final ImageSanitizer sanitizer;
    private final LectureRepository lectures;
    private final LectureDeletion deletion;

    @PersistenceContext
    private EntityManager em;

    public CourseService(CourseRepository courses, GradeRepository grades,
                         CourseImageRepository images, ImageSanitizer sanitizer,
                         LectureRepository lectures, LectureDeletion deletion) {
        this.courses = courses;
        this.grades = grades;
        this.images = images;
        this.sanitizer = sanitizer;
        this.lectures = lectures;
        this.deletion = deletion;
    }

    @Transactional(readOnly = true)
    public Page<CourseSummary> search(String q, UUID gradeId, String status, String type, Pageable pageable) {
        Page<Course> page = courses.search(q == null ? "" : q.strip(), gradeId, status, type, pageable);
        Map<UUID, String> gradeLabels = gradeLabelMap();
        Map<UUID, Long> counts = lectureCounts(page.getContent().stream().map(Course::getId).toList());
        return page.map(c -> new CourseSummary(c.getId(), c.getName(), c.getGradeId(),
                gradeLabels.get(c.getGradeId()), c.getStatus(), c.getType(),
                counts.getOrDefault(c.getId(), 0L), c.getDescription(), version(c)));
    }

    @Transactional(readOnly = true)
    public CourseDetail get(UUID id) {
        Course c = load(id);
        long lectureCount = lectureCounts(List.of(id)).getOrDefault(id, 0L);
        return new CourseDetail(c.getId(), c.getName(), c.getGradeId(),
                gradeLabelMap().get(c.getGradeId()), c.getStatus(), c.getType(),
                lectureCount, c.getCreatedAt(), c.getDescription(), version(c));
    }

    @Transactional
    public CourseDetail create(CourseRequest req, UUID creatorId) {
        Course c = new Course();
        c.setName(req.name().strip());
        c.setGradeId(req.grade_id());
        c.setDescription(req.description().trim());
        c.setStatus(req.status() == null ? "active" : req.status());
        c.setType(req.type() == null ? "online" : req.type());
        c.setCreatorId(creatorId);
        c.markPublishedIfActive();
        courses.save(c);
        return get(c.getId());
    }

    @Transactional
    public CourseDetail update(UUID id, CourseRequest req) {
        Course c = load(id);
        if (!c.getGradeId().equals(req.grade_id())) requireFreeToMove(id);
        c.setName(req.name().strip());
        c.setGradeId(req.grade_id());
        c.setDescription(req.description().trim());
        if (req.status() != null) c.setStatus(req.status());
        if (req.type() != null) c.setType(req.type());
        c.markPublishedIfActive();
        courses.save(c);
        return get(c.getId());
    }

    /** Status-only toggle (active/inactive); avoids full-update validation on legacy rows. */
    @Transactional
    public CourseDetail setStatus(UUID id, String status) {
        Course c = load(id);
        c.setStatus(status);
        c.markPublishedIfActive();
        courses.save(c);
        return get(c.getId());
    }

    /**
     * An offer sells lectures of its own grade only, and a lecture's own code works
     * only for the grade of its course. Moving the course would leave the offer
     * impossible to save again, and those codes useless to the students holding them.
     */
    private void requireFreeToMove(UUID id) {
        Object[] tied = (Object[]) em.createNativeQuery("""
                select (select string_agg(distinct '«' || trim(o.name) || '»', '، ')
                        from lecture l join offer_lecture ol on ol.lecture_id = l.id join offer o on o.id = ol.offer_id
                        where l.course_id = :id),
                       (select count(*) from voucher v join lecture l on l.id = v.lecture_id
                        where l.course_id = :id and v.status = 'unused')""")
                .setParameter("id", id).getSingleResult();
        if (tied[0] != null) {
            throw new BusinessRuleException("لا يمكن تغيير صف الكورس لأن له محاضرات في عروض: " + tied[0]
                    + ". أخرجها من العروض أولًا");
        }
        long codes = ((Number) tied[1]).longValue();
        if (codes > 0) {
            throw new BusinessRuleException("لا يمكن تغيير صف الكورس لأن لمحاضراته أكوادًا لم تُستخدم بعد (" + codes
                    + "). أوقف هذه الأكواد أولًا");
        }
    }

    /** Same rule as deleting a lecture, over all of its lectures: see {@link LectureDeletion}. */
    @Transactional
    public void delete(UUID id) {
        // Locked first, so no lecture is added to it between the check and the delete.
        courses.lock(id).orElseThrow(CourseService::notFound);
        deletion.prepare(lectures.idsOf(id), true);
        courses.delete(load(id)); // lectures/items/files' rows cascade via DB FKs
    }

    /** Cover image: stored as a sanitized 1280x720 JPEG (16:9, a video thumbnail). Returns the new version. */
    @Transactional
    public long setImage(UUID id, MultipartFile file) {
        if (!courses.existsById(id)) throw notFound();
        byte[] jpeg = sanitizer.toJpeg(file, 1280, 720);
        Course c = lockForImage(id);
        Instant now = Instant.now();
        CourseImage img = images.findById(id).orElseGet(() -> {
            CourseImage fresh = new CourseImage();
            fresh.setCourseId(id);
            return fresh;
        });
        img.setImage(jpeg);
        img.setContentType("image/jpeg");
        img.setUpdatedAt(now);
        images.save(img);
        c.setImageUpdatedAt(now);
        courses.save(c);
        return now.toEpochMilli();
    }

    @Transactional
    public void removeImage(UUID id) {
        Course c = lockForImage(id);
        images.findById(id).ifPresent(images::delete);
        c.setImageUpdatedAt(null);
        courses.save(c);
    }

    /** Two pictures sent at once take turns: the last one stays. */
    private Course lockForImage(UUID id) {
        Course c = em.find(Course.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (c == null) throw notFound();
        return c;
    }

    @Transactional(readOnly = true)
    public CourseImage image(UUID id) {
        return images.findById(id).orElseThrow(() -> new ResourceNotFoundException("لا توجد صورة للكورس"));
    }

    private static Long version(Course c) {
        return c.getImageUpdatedAt() == null ? null : c.getImageUpdatedAt().toEpochMilli();
    }

    private Course load(UUID id) {
        return courses.findById(id).orElseThrow(CourseService::notFound);
    }

    private static ResourceNotFoundException notFound() {
        return new ResourceNotFoundException("الكورس غير موجود");
    }

    private Map<UUID, Long> lectureCounts(List<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        Map<UUID, Long> map = new HashMap<>();
        for (Object[] row : courses.lectureCounts(ids)) {
            map.put((UUID) row[0], (Long) row[1]);
        }
        return map;
    }

    private Map<UUID, String> gradeLabelMap() {
        return grades.findAll().stream().collect(Collectors.toMap(Grade::getId, Grade::getLabelAr));
    }
}

package com.online.catalog.course;

import com.online.catalog.course.CourseDtos.CourseDetail;
import com.online.catalog.course.CourseDtos.CourseRequest;
import com.online.catalog.course.CourseDtos.CourseSummary;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import jakarta.persistence.EntityManager;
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

    @PersistenceContext
    private EntityManager em;

    public CourseService(CourseRepository courses, GradeRepository grades,
                         CourseImageRepository images, ImageSanitizer sanitizer) {
        this.courses = courses;
        this.grades = grades;
        this.images = images;
        this.sanitizer = sanitizer;
    }

    @Transactional(readOnly = true)
    public Page<CourseSummary> search(String q, UUID gradeId, String status, String type, Pageable pageable) {
        Page<Course> page = courses.search(q, gradeId, status, type, pageable);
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
        c.setName(req.name());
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
        c.setName(req.name());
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

    @Transactional
    public void delete(UUID id) {
        Course c = load(id);
        // Same rule as a lecture delete, over all of its lectures: codes/batches of
        // them (FK), codes of any type spent on them (used_lecture_id), or an
        // active enrollment refuse it; the cascade would wipe what students paid for.
        long codes = ((Number) em.createNativeQuery("""
                select (select count(*) from voucher v join lecture l on l.id = v.lecture_id where l.course_id = :id)
                     + (select count(*) from voucher v join lecture l on l.id = v.used_lecture_id where l.course_id = :id)
                     + (select count(*) from voucher_batch b join lecture l on l.id = b.lecture_id where l.course_id = :id)""")
                .setParameter("id", id).getSingleResult()).longValue();
        if (codes > 0) {
            throw new BusinessRuleException("لا يمكن حذف كورس مرتبط بأكواد. أوقفه بدلًا من حذفه");
        }
        long enrolled = ((Number) em.createNativeQuery("""
                select count(*) from enrollment e join lecture l on l.id = e.lecture_id
                where l.course_id = :id and e.status = 'active'""")
                .setParameter("id", id).getSingleResult()).longValue();
        if (enrolled > 0) {
            throw new BusinessRuleException("لا يمكن حذف كورس فيه طلاب مشتركون. أوقفه بدلًا من حذفه");
        }
        courses.delete(c); // lectures/items/materials cascade via DB FKs
    }

    /** Cover image: stored as a sanitized 1280x720 JPEG (16:9, a video thumbnail). Returns the new version. */
    @Transactional
    public long setImage(UUID id, MultipartFile file) {
        Course c = load(id);
        byte[] jpeg = sanitizer.toJpeg(file, 1280, 720);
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
        Course c = load(id);
        images.findById(id).ifPresent(images::delete);
        c.setImageUpdatedAt(null);
        courses.save(c);
    }

    @Transactional(readOnly = true)
    public CourseImage image(UUID id) {
        return images.findById(id).orElseThrow(() -> new ResourceNotFoundException("لا توجد صورة للكورس"));
    }

    private static Long version(Course c) {
        return c.getImageUpdatedAt() == null ? null : c.getImageUpdatedAt().toEpochMilli();
    }

    private Course load(UUID id) {
        return courses.findById(id).orElseThrow(() -> new ResourceNotFoundException("الكورس غير موجود"));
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

package com.online.catalog.lecture;

import com.online.catalog.course.CourseRepository;
import com.online.catalog.lecture.LectureDtos.LectureDto;
import com.online.catalog.lecture.LectureDtos.LectureRequest;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class LectureService {

    private final LectureRepository lectures;
    private final CourseRepository courses;

    @PersistenceContext
    private EntityManager em;

    public LectureService(LectureRepository lectures, CourseRepository courses) {
        this.lectures = lectures;
        this.courses = courses;
    }

    @Transactional(readOnly = true)
    public List<LectureDto> listByCourse(UUID courseId) {
        List<Lecture> rows = lectures.findByCourseIdOrderByCreatedAtDesc(courseId);
        Map<UUID, Long> counts = itemCounts(rows.stream().map(Lecture::getId).toList());
        return rows.stream().map(l -> toDto(l, counts.getOrDefault(l.getId(), 0L))).toList();
    }

    @Transactional(readOnly = true)
    public LectureDto get(UUID id) {
        Lecture l = load(id);
        return toDto(l, itemCounts(List.of(id)).getOrDefault(id, 0L));
    }

    @Transactional
    public LectureDto create(UUID courseId, LectureRequest req) {
        if (!courses.existsById(courseId)) {
            throw new ResourceNotFoundException("الكورس غير موجود");
        }
        Lecture l = new Lecture();
        l.setCourseId(courseId);
        l.setName(req.name());
        l.setDescription(textOrNull(req.description()));
        l.setPrice(req.price() == null ? BigDecimal.ZERO : req.price());
        l.setStatus(req.status() == null ? "active" : req.status());
        l.markPublishedIfActive();
        lectures.save(l);
        return toDto(l, 0L);
    }

    @Transactional
    public LectureDto update(UUID id, LectureRequest req) {
        Lecture l = load(id);
        l.setName(req.name());
        if (req.description() != null) l.setDescription(textOrNull(req.description()));
        if (req.price() != null) l.setPrice(req.price());
        if (req.status() != null) l.setStatus(req.status());
        l.markPublishedIfActive();
        lectures.save(l);
        return get(id);
    }

    @Transactional
    public LectureDto setStatus(UUID id, String status) {
        Lecture l = load(id);
        l.setStatus(status);
        l.markPublishedIfActive();
        lectures.save(l);
        return get(id);
    }

    /**
     * Deleting cascades (DB FKs) to the lecture's items, materials and
     * enrollments, and through the items to students' attempts, notes and
     * questions. So it is refused while anything students paid for points at
     * it: its lecture codes/batches (also an FK), a code of any type spent on
     * it (used_lecture_id), or an active enrollment. Staff hide it instead.
     */
    @Transactional
    public void delete(UUID id) {
        Lecture l = load(id);
        long codes = ((Number) em.createNativeQuery("""
                select (select count(*) from voucher where lecture_id = :id or used_lecture_id = :id)
                     + (select count(*) from voucher_batch where lecture_id = :id)""")
                .setParameter("id", id).getSingleResult()).longValue();
        if (codes > 0) {
            throw new BusinessRuleException("لا يمكن حذف محاضرة مرتبطة بأكواد. أوقفها بدلًا من حذفها");
        }
        long enrolled = ((Number) em.createNativeQuery(
                        "select count(*) from enrollment where lecture_id = :id and status = 'active'")
                .setParameter("id", id).getSingleResult()).longValue();
        if (enrolled > 0) {
            throw new BusinessRuleException("لا يمكن حذف محاضرة فيها طلاب مشتركون. أوقفها بدلًا من حذفها");
        }
        lectures.delete(l); // items/materials cascade via DB FKs
    }

    private static String textOrNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private Lecture load(UUID id) {
        return lectures.findById(id).orElseThrow(() -> new ResourceNotFoundException("المحاضرة غير موجودة"));
    }

    private Map<UUID, Long> itemCounts(List<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        Map<UUID, Long> map = new HashMap<>();
        for (Object[] row : lectures.itemCounts(ids)) {
            map.put((UUID) row[0], (Long) row[1]);
        }
        return map;
    }

    private LectureDto toDto(Lecture l, long itemCount) {
        return new LectureDto(l.getId(), l.getCourseId(), l.getName(), l.getDescription(), l.getPrice(), l.getStatus(), itemCount);
    }
}

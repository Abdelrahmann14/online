package com.online.catalog.lecture;

import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.lecture.LectureDtos.LectureDto;
import com.online.catalog.lecture.LectureDtos.LectureRequest;
import com.online.common.exception.ResourceNotFoundException;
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
    private final LectureDeletion deletion;

    public LectureService(LectureRepository lectures, CourseRepository courses, LectureDeletion deletion) {
        this.lectures = lectures;
        this.courses = courses;
        this.deletion = deletion;
    }

    @Transactional(readOnly = true)
    public List<LectureDto> listByCourse(UUID courseId) {
        List<Lecture> rows = lectures.findByCourseIdOrderByCreatedAtDesc(courseId);
        if (rows.isEmpty() && !courses.existsById(courseId)) throw noCourse();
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
        Course course = courses.findById(courseId).orElseThrow(LectureService::noCourse);
        Lecture l = new Lecture();
        l.setCourseId(courseId);
        l.setName(req.name().strip());
        l.setDescription(textOrNull(req.description()));
        l.setPrice(isCenter(course) || req.price() == null ? BigDecimal.ZERO : req.price());
        l.setStatus(req.status() == null ? "active" : req.status());
        l.markPublishedIfActive();
        lectures.save(l);
        return toDto(l, 0L);
    }

    @Transactional
    public LectureDto update(UUID id, LectureRequest req) {
        Lecture l = load(id);
        l.setName(req.name().strip());
        if (req.description() != null) l.setDescription(textOrNull(req.description()));
        // Center lectures are free whatever is stored: what was entered before the
        // course became a center one stays, for the day it is sold online again.
        if (req.price() != null && !courses.findById(l.getCourseId()).map(LectureService::isCenter).orElse(false)) {
            l.setPrice(req.price());
        }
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

    /** Refused while anything students have or paid for points at it: see {@link LectureDeletion}. */
    @Transactional
    public void delete(UUID id) {
        deletion.prepare(List.of(id), false);
        lectures.delete(load(id)); // items, files' rows and closed enrollments cascade via DB FKs
    }

    private static boolean isCenter(Course c) {
        return "center".equals(c.getType());
    }

    private static ResourceNotFoundException noCourse() {
        return new ResourceNotFoundException("الكورس غير موجود");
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

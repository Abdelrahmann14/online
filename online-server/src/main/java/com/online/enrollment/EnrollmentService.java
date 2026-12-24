package com.online.enrollment;

import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.lecture.Lecture;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.ResourceNotFoundException;
import com.online.enrollment.EnrollmentDtos.LectureStudent;
import com.online.enrollment.EnrollmentDtos.MemberLecture;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class EnrollmentService {

    private final EnrollmentRepository enrollments;
    private final UserRepository users;
    private final LectureRepository lectures;
    private final CourseRepository courses;

    public EnrollmentService(EnrollmentRepository enrollments, UserRepository users,
                             LectureRepository lectures, CourseRepository courses) {
        this.enrollments = enrollments;
        this.users = users;
        this.lectures = lectures;
        this.courses = courses;
    }

    @Transactional(readOnly = true)
    public org.springframework.data.domain.Page<LectureStudent> lectureStudents(
            UUID lectureId, org.springframework.data.domain.Pageable page) {
        org.springframework.data.domain.Page<Enrollment> rows =
                enrollments.findByLectureIdAndStatusOrderByCreatedAtDesc(lectureId, "active", page);
        Map<UUID, AppUser> byId = rows.isEmpty() ? Map.of()
                : users.findAllById(rows.getContent().stream().map(Enrollment::getUserId).toList())
                    .stream().collect(Collectors.toMap(AppUser::getId, Function.identity()));
        return rows.map(e -> {
            AppUser u = byId.get(e.getUserId());
            return new LectureStudent(e.getUserId(),
                    u != null ? u.getFirstName() : "?", u != null ? u.getSecondName() : "",
                    u != null ? u.getEmail() : "", e.getSource(), e.getCreatedAt());
        });
    }

    @Transactional(readOnly = true)
    public List<MemberLecture> memberLectures(UUID userId) {
        List<Enrollment> rows = enrollments.findByUserIdOrderByCreatedAtDesc(userId);
        if (rows.isEmpty()) return List.of();
        Map<UUID, Lecture> lectureMap = lectures.findAllById(rows.stream().map(Enrollment::getLectureId).toList())
                .stream().collect(Collectors.toMap(Lecture::getId, Function.identity()));
        Map<UUID, Course> courseMap = courses.findAllById(
                lectureMap.values().stream().map(Lecture::getCourseId).distinct().toList())
                .stream().collect(Collectors.toMap(Course::getId, Function.identity()));
        return rows.stream().map(e -> {
            Lecture l = lectureMap.get(e.getLectureId());
            Course c = l != null ? courseMap.get(l.getCourseId()) : null;
            return new MemberLecture(e.getId(), e.getLectureId(),
                    l != null ? l.getName() : "?", c != null ? c.getName() : "",
                    e.getSource(), e.getStatus(), e.getCreatedAt());
        }).toList();
    }

    @Transactional
    public void enrollManual(UUID userId, UUID lectureId) {
        if (!lectures.existsById(lectureId)) throw new ResourceNotFoundException("المحاضرة غير موجودة");
        if (!users.existsById(userId)) throw new ResourceNotFoundException("الطالب غير موجود");
        Enrollment existing = enrollments.findByUserIdAndLectureId(userId, lectureId).orElse(null);
        if (existing != null) {
            if ("active".equals(existing.getStatus())) return; // already has it; keep its source
            // Reactivated by the admin: the access now comes from this manual grant.
            existing.setStatus("active");
            existing.setSource("manual");
            existing.setVoucherId(null);
            existing.setUpdatedAt(Instant.now());
            enrollments.save(existing);
            return;
        }
        Enrollment e = new Enrollment();
        e.setUserId(userId);
        e.setLectureId(lectureId);
        e.setSource("manual");
        e.setStatus("active");
        enrollments.save(e);
    }

    @Transactional
    public void revoke(UUID enrollmentId) {
        Enrollment e = enrollments.findById(enrollmentId)
                .orElseThrow(() -> new ResourceNotFoundException("الاشتراك غير موجود"));
        e.setStatus("revoked");
        e.setUpdatedAt(Instant.now());
        enrollments.save(e);
    }
}

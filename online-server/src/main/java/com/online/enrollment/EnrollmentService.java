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
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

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
        Map<String, String> staff = staffNames(rows);
        return rows.stream().map(e -> {
            Lecture l = lectureMap.get(e.getLectureId());
            Course c = l != null ? courseMap.get(l.getCourseId()) : null;
            return new MemberLecture(e.getId(), e.getLectureId(),
                    l != null ? l.getName() : "?", c != null ? c.getName() : "",
                    e.getSource(), e.getStatus(), e.getCreatedAt(),
                    staff.get(e.getGrantedBy()), staff.get(e.getRevokedBy()), e.getRevokedAt());
        }).toList();
    }

    /** Account id -> name of everyone who gave or took back one of these by hand. */
    private Map<String, String> staffNames(List<Enrollment> rows) {
        List<UUID> ids = rows.stream().flatMap(e -> Stream.of(e.getGrantedBy(), e.getRevokedBy()).filter(Objects::nonNull))
                .filter(id -> !Enrollment.OFFER_ACTOR.equals(id)).distinct().map(UUID::fromString).toList();
        Map<String, String> names = new HashMap<>();
        names.put(Enrollment.OFFER_ACTOR, "تعديل محتوى العرض");
        ids.forEach(id -> names.put(id.toString(), "حساب محذوف"));
        if (!ids.isEmpty()) {
            users.findAllById(ids).forEach(u -> names.put(u.getId().toString(),
                    (u.getFirstName() + " " + (u.getSecondName() == null ? "" : u.getSecondName())).strip()));
        }
        return names;
    }

    /** Staff open a lecture for a student by hand; {@code actor} is kept on the row. */
    @Transactional
    public void enrollManual(UUID userId, UUID lectureId, String actor) {
        if (!lectures.existsById(lectureId)) throw new ResourceNotFoundException("المحاضرة غير موجودة");
        if (!users.existsById(userId)) throw new ResourceNotFoundException("الطالب غير موجود");
        Enrollment existing = enrollments.findByUserIdAndLectureId(userId, lectureId).orElse(null);
        if (existing != null) {
            if ("active".equals(existing.getStatus())) return; // already has it; keep its source
            // Taken back earlier, given again now. What the student paid for with a
            // code stays that purchase (its code, date and place in the statistics);
            // anything else is a new grant from today. So is a lecture that has left
            // the offer it came from: tied to the offer, its next change would close it again.
            boolean purchase = existing.getVoucherId() != null
                    && (!"offer".equals(existing.getSource()) || enrollments.offerHolds(existing.getVoucherId(), lectureId));
            existing.setStatus("active");
            existing.setGrantedBy(actor);
            existing.setUpdatedAt(Instant.now());
            if (!purchase) {
                existing.setSource("manual");
                existing.setVoucherId(null);
                existing.setCreatedAt(Instant.now());
            }
            enrollments.save(existing);
            return;
        }
        Enrollment e = new Enrollment();
        e.setUserId(userId);
        e.setLectureId(lectureId);
        e.setSource("manual");
        e.setGrantedBy(actor);
        e.setStatus("active");
        enrollments.save(e);
    }

    /** Takes the access back. Watched videos, attempts and notes stay; giving it again brings them back into reach. */
    @Transactional
    public void revoke(UUID enrollmentId, String actor) {
        Enrollment e = enrollments.findById(enrollmentId)
                .orElseThrow(() -> new ResourceNotFoundException("الاشتراك غير موجود"));
        if ("revoked".equals(e.getStatus())) return; // keep who did it first
        e.setStatus("revoked");
        e.setRevokedBy(actor);
        e.setRevokedAt(Instant.now());
        e.setUpdatedAt(Instant.now());
        enrollments.save(e);
    }
}

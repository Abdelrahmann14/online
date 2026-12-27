package com.online.enrollment;

import com.online.enrollment.EnrollmentDtos.LectureStudent;
import com.online.enrollment.EnrollmentDtos.ManualEnroll;
import com.online.enrollment.EnrollmentDtos.MemberLecture;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class EnrollmentController {

    private final EnrollmentService service;

    public EnrollmentController(EnrollmentService service) {
        this.service = service;
    }

    @GetMapping("/lectures/{lectureId}/students")
    @PreAuthorize("hasAuthority('PERM_read:enrollments')")
    public org.springframework.data.domain.Page<LectureStudent> lectureStudents(
            @PathVariable UUID lectureId,
            @org.springframework.data.web.PageableDefault(size = 50) org.springframework.data.domain.Pageable pageable) {
        return service.lectureStudents(lectureId, pageable);
    }

    @GetMapping("/users/{userId}/lectures")
    @PreAuthorize("hasAuthority('PERM_read:enrollments')")
    public List<MemberLecture> memberLectures(@PathVariable UUID userId) {
        return service.memberLectures(userId);
    }

    @PostMapping("/enrollments")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:enrollments')")
    public void enroll(@Valid @RequestBody ManualEnroll req, Principal principal) {
        service.enrollManual(req.user_id(), req.lecture_id(), principal.getName());
    }

    @PutMapping("/enrollments/{id}/revoke")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_revoke:enrollments')")
    public void revoke(@PathVariable UUID id, Principal principal) {
        service.revoke(id, principal.getName());
    }
}

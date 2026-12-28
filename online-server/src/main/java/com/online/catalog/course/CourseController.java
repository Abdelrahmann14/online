package com.online.catalog.course;

import com.online.catalog.course.CourseDtos.CourseDetail;
import com.online.catalog.course.CourseDtos.CourseRequest;
import com.online.catalog.course.CourseDtos.CourseSummary;
import com.online.catalog.course.CourseDtos.StatusRequest;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/courses")
public class CourseController {

    private final CourseService service;

    public CourseController(CourseService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:courses')")
    public Page<CourseSummary> list(
            @RequestParam(required = false) String q,
            @RequestParam(name = "grade_id", required = false) UUID gradeId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String type,
            // Courses brought in together share their time: without the id a page could repeat one and skip another.
            @PageableDefault(size = 10, sort = {"createdAt", "id"}, direction = Sort.Direction.DESC) Pageable pageable) {
        return service.search(q, gradeId, status, type, pageable);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_read:courses')")
    public CourseDetail get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:courses')")
    public CourseDetail create(@Valid @RequestBody CourseRequest req, @AuthenticationPrincipal String userId) {
        return service.create(req, UUID.fromString(userId));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_update:courses')")
    public CourseDetail update(@PathVariable UUID id, @Valid @RequestBody CourseRequest req) {
        return service.update(id, req);
    }

    @PutMapping("/{id}/status")
    @PreAuthorize("hasAuthority('PERM_update:courses')")
    public CourseDetail setStatus(@PathVariable UUID id, @Valid @RequestBody StatusRequest req) {
        return service.setStatus(id, req.status());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:courses')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    @PutMapping(value = "/{id}/image", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('PERM_update:courses')")
    public java.util.Map<String, Long> setImage(@PathVariable UUID id,
                                                @org.springframework.web.bind.annotation.RequestParam("file")
                                                org.springframework.web.multipart.MultipartFile file) {
        return java.util.Map.of("image_version", service.setImage(id, file));
    }

    @DeleteMapping("/{id}/image")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_update:courses')")
    public void removeImage(@PathVariable UUID id) {
        service.removeImage(id);
    }
}

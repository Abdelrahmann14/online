package com.online.catalog.lecture;

import com.online.catalog.lecture.LectureDtos.LectureDto;
import com.online.catalog.lecture.LectureDtos.LectureRequest;
import com.online.catalog.lecture.LectureDtos.StatusRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class LectureController {

    private final LectureService service;

    public LectureController(LectureService service) {
        this.service = service;
    }

    @GetMapping("/courses/{courseId}/lectures")
    @PreAuthorize("hasAuthority('PERM_read:courses')")
    public List<LectureDto> list(@PathVariable UUID courseId) {
        return service.listByCourse(courseId);
    }

    @PostMapping("/courses/{courseId}/lectures")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:course:lectures')")
    public LectureDto create(@PathVariable UUID courseId, @Valid @RequestBody LectureRequest req) {
        return service.create(courseId, req);
    }

    @GetMapping("/lectures/{id}")
    @PreAuthorize("hasAuthority('PERM_read:courses')")
    public LectureDto get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PutMapping("/lectures/{id}")
    @PreAuthorize("hasAuthority('PERM_update:course:lectures')")
    public LectureDto update(@PathVariable UUID id, @Valid @RequestBody LectureRequest req) {
        return service.update(id, req);
    }

    @PutMapping("/lectures/{id}/status")
    @PreAuthorize("hasAuthority('PERM_update:course:lectures')")
    public LectureDto setStatus(@PathVariable UUID id, @Valid @RequestBody StatusRequest req) {
        return service.setStatus(id, req.status());
    }

    @DeleteMapping("/lectures/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:course:lectures')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }
}

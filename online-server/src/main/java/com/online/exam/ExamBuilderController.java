package com.online.exam;

import com.online.exam.dto.ExamDtos.QuestionDto;
import com.online.exam.dto.ExamDtos.QuestionRequest;
import com.online.exam.dto.ExamDtos.Reorder;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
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
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class ExamBuilderController {

    private final ExamBuilderService service;

    public ExamBuilderController(ExamBuilderService service) {
        this.service = service;
    }

    @GetMapping("/exams/{examItemId}/questions")
    @PreAuthorize("hasAuthority('PERM_read:exams')")
    public List<QuestionDto> list(@PathVariable UUID examItemId) {
        return service.listQuestions(examItemId);
    }

    @PostMapping("/exams/{examItemId}/questions")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:exam:questions')")
    public QuestionDto create(@PathVariable UUID examItemId, @Valid @RequestBody QuestionRequest req) {
        return service.create(examItemId, req);
    }

    @PutMapping("/exams/{examItemId}/questions/reorder")
    @PreAuthorize("hasAuthority('PERM_update:exam:questions')")
    public List<QuestionDto> reorder(@PathVariable UUID examItemId, @RequestBody Reorder req) {
        return service.reorder(examItemId, req.ordered_ids());
    }

    @PutMapping("/questions/{id}")
    @PreAuthorize("hasAuthority('PERM_update:exam:questions')")
    public QuestionDto update(@PathVariable UUID id, @Valid @RequestBody QuestionRequest req) {
        return service.update(id, req);
    }

    @DeleteMapping("/questions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:exam:questions')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    /* ── Question image ── */

    @PutMapping(value = "/questions/{id}/image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('PERM_update:exam:questions')")
    public QuestionDto setImage(@PathVariable UUID id, @RequestParam("file") MultipartFile file,
                                @RequestParam(required = false) Long version) {
        return service.setImage(id, file, version);
    }

    @DeleteMapping("/questions/{id}/image")
    @PreAuthorize("hasAuthority('PERM_update:exam:questions')")
    public QuestionDto removeImage(@PathVariable UUID id) {
        return service.removeImage(id);
    }

    // Any authenticated user: staff (read:exams) always; students once they
    // have an attempt on the exam (checked in service). v = the picture's version:
    // an attempt keeps showing the picture it started with after it is replaced.
    @GetMapping("/questions/{id}/image")
    public ResponseEntity<byte[]> image(@PathVariable UUID id, @RequestParam(required = false) Long v,
                                        Authentication auth) {
        boolean staff = auth.getAuthorities().stream()
                .anyMatch(a -> "PERM_read:exams".equals(a.getAuthority()));
        UUID userId;
        try {
            userId = UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            userId = null;
        }
        ExamBuilderService.Image img = service.image(id, v, userId, staff);
        // Always asked for again (the permission may be gone), but an unchanged
        // picture is answered 304, not sent a second time over a slow line.
        return ResponseEntity.ok()
                .eTag("\"" + id + "-" + img.version() + "\"")
                .contentType(MediaType.parseMediaType(img.contentType()))
                .cacheControl(CacheControl.noCache().cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(img.bytes());
    }
}

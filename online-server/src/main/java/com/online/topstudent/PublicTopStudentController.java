package com.online.topstudent;

import com.online.topstudent.TopStudentDtos.PublicStudent;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** The top students as visitors see them (permitAll for GET /api/public/**). Photos are
 *  asked for with ?v=<photo_version>, so each version is cached for long. Not there at
 *  all while the part is set aside. */
@RestController
@ConditionalOnProperty("app.top-students.enabled")
@RequestMapping("/api/public/top-students")
public class PublicTopStudentController {

    private final TopStudentService service;

    public PublicTopStudentController(TopStudentService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<PublicStudent>> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noCache()).body(service.publicList());
    }

    @GetMapping("/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable UUID id) {
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_JPEG)
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePublic())
                .header("X-Content-Type-Options", "nosniff")
                .body(service.publicPhoto(id));
    }
}

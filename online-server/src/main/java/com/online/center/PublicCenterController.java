package com.online.center;

import com.online.center.CenterDtos.PublicCenter;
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

/** The centers and their weekly times as visitors see them (permitAll for GET /api/public/**). Photos
 *  are plain <img src> with ?v=<photo_version>, so each version is cached for long. */
@RestController
@RequestMapping("/api/public/centers")
public class PublicCenterController {

    private final CenterService service;

    public PublicCenterController(CenterService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<PublicCenter>> list() {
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

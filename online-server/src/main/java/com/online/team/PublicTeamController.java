package com.online.team;

import com.online.team.TeamDtos.PublicMember;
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

/** The team as visitors see it (permitAll for GET /api/public/**). Photos are
 *  plain <img src> with ?v=<photo_version>, so each version is cached for long. */
@RestController
@RequestMapping("/api/public/team")
public class PublicTeamController {

    private final TeamService service;

    public PublicTeamController(TeamService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<PublicMember>> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noCache()).body(service.publicList());
    }

    @GetMapping("/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable UUID id) {
        TeamPhoto photo = service.publicPhoto(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.getContentType()))
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePublic())
                .header("X-Content-Type-Options", "nosniff")
                .body(photo.getImage());
    }
}

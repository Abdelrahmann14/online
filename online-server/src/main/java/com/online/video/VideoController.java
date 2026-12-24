package com.online.video;

import com.online.video.VideoDtos.PlayGrant;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Student video playback. Access + view accounting enforced server-side. */
@RestController
@RequestMapping("/api/lectures/{lectureId}/items/{itemId}/video")
public class VideoController {

    private final VideoService service;

    public VideoController(VideoService service) {
        this.service = service;
    }

    @PostMapping("/play-grant")
    public PlayGrant playGrant(@AuthenticationPrincipal String userId,
                               @PathVariable UUID lectureId, @PathVariable UUID itemId) {
        return service.playGrant(UUID.fromString(userId), lectureId, itemId);
    }

    @PostMapping("/complete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void complete(@AuthenticationPrincipal String userId,
                         @PathVariable UUID lectureId, @PathVariable UUID itemId) {
        service.complete(UUID.fromString(userId), lectureId, itemId);
    }
}

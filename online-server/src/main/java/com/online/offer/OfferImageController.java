package com.online.offer;

import com.online.offer.entity.OfferImage;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** Offer covers are public images (plain <img src>), like course covers. The
 *  client appends ?v=<image_version>, so each version can be cached for long. */
@RestController
@RequestMapping("/api/public/offers")
public class OfferImageController {

    private final OfferService service;

    public OfferImageController(OfferService service) {
        this.service = service;
    }

    @GetMapping("/{id}/image")
    public ResponseEntity<byte[]> image(@PathVariable UUID id) {
        OfferImage img = service.image(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(img.getContentType()))
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePublic())
                .header("X-Content-Type-Options", "nosniff")
                .body(img.getImage());
    }
}

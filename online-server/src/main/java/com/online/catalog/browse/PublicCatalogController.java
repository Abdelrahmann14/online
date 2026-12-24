package com.online.catalog.browse;

import com.online.catalog.browse.CatalogDtos.PublicOverview;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.concurrent.TimeUnit;

/** Unauthenticated, read-only data for the public landing page (permitAll in
 *  SecurityConfig for GET /api/public/**). Names and counts only. */
@RestController
@RequestMapping("/api/public")
public class PublicCatalogController {

    private final CatalogService service;

    public PublicCatalogController(CatalogService service) {
        this.service = service;
    }

    @GetMapping("/overview")
    public ResponseEntity<PublicOverview> overview() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(5, TimeUnit.MINUTES).cachePublic())
                .body(service.publicOverview());
    }
}

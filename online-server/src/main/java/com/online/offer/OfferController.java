package com.online.offer;

import com.online.offer.OfferDtos.OfferDetail;
import com.online.offer.OfferDtos.OfferRequest;
import com.online.offer.OfferDtos.OfferSummary;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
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
@RequestMapping("/api/offers")
public class OfferController {

    private final OfferService service;

    public OfferController(OfferService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:offers')")
    public Page<OfferSummary> list(
            @RequestParam(required = false) String q,
            @RequestParam(name = "grade_id", required = false) UUID gradeId,
            @RequestParam(required = false) String status,
            @PageableDefault(size = 10, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        return service.search(q, gradeId, status, pageable);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_read:offers')")
    public OfferDetail get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:offers')")
    public OfferDetail create(@Valid @RequestBody OfferRequest req) {
        return service.create(req);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_update:offers')")
    public OfferDetail update(@PathVariable UUID id, @Valid @RequestBody OfferRequest req) {
        return service.update(id, req);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:offers')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    @PutMapping(value = "/{id}/image", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('PERM_update:offers')")
    public java.util.Map<String, Long> setImage(@PathVariable UUID id,
                                                @RequestParam("file") org.springframework.web.multipart.MultipartFile file) {
        return java.util.Map.of("image_version", service.setImage(id, file));
    }

    @DeleteMapping("/{id}/image")
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_update:offers')")
    public void removeImage(@PathVariable UUID id) {
        service.removeImage(id);
    }
}

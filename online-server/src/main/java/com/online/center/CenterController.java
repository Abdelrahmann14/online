package com.online.center;

import com.online.center.CenterDtos.ActiveBody;
import com.online.center.CenterDtos.CenterAdmin;
import com.online.center.CenterDtos.CenterBody;
import com.online.center.CenterDtos.ReorderBody;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** Dashboard management of the centers. */
@RestController
@RequestMapping("/api/centers")
@PreAuthorize("hasAuthority('PERM_update:centers')")
public class CenterController {

    private final CenterService service;

    public CenterController(CenterService service) {
        this.service = service;
    }

    /** Whoever writes the schedule picks a center from here. */
    @GetMapping
    @PreAuthorize("hasAnyAuthority('PERM_update:centers','PERM_update:schedule')")
    public List<CenterAdmin> list() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CenterAdmin create(@Valid @RequestBody CenterBody body) {
        return service.create(body);
    }

    @PutMapping("/{id}")
    public CenterAdmin update(@PathVariable UUID id, @Valid @RequestBody CenterBody body) {
        return service.update(id, body);
    }

    @PutMapping("/{id}/active")
    public CenterAdmin setActive(@PathVariable UUID id, @Valid @RequestBody ActiveBody body) {
        return service.setActive(id, body.active());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    @PutMapping("/order")
    public List<CenterAdmin> reorder(@Valid @RequestBody ReorderBody body) {
        return service.reorder(body.ids(), body.was());
    }

    @PutMapping(value = "/{id}/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public CenterAdmin setPhoto(@PathVariable UUID id, @RequestParam("file") MultipartFile file) {
        return service.setPhoto(id, file);
    }

    @DeleteMapping("/{id}/photo")
    public CenterAdmin removePhoto(@PathVariable UUID id) {
        return service.removePhoto(id);
    }

    /** Hidden centers too, unlike the public address. */
    @GetMapping("/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable UUID id) {
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_JPEG)
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePrivate())
                .body(service.photo(id));
    }
}

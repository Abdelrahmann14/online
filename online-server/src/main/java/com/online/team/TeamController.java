package com.online.team;

import com.online.team.TeamDtos.ActiveBody;
import com.online.team.TeamDtos.MemberAdmin;
import com.online.team.TeamDtos.MemberBody;
import com.online.team.TeamDtos.ReorderBody;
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
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** Dashboard management of the team. Whoever adds a person may also give them their photo. */
@RestController
@RequestMapping("/api/team")
public class TeamController {

    private final TeamService service;

    public TeamController(TeamService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAnyAuthority('PERM_create:team','PERM_update:team','PERM_delete:team')")
    public List<MemberAdmin> list() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:team')")
    public MemberAdmin create(@Valid @RequestBody MemberBody body) {
        return service.create(body);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_update:team')")
    public MemberAdmin update(@PathVariable UUID id, @Valid @RequestBody MemberBody body) {
        return service.update(id, body);
    }

    @PutMapping("/{id}/active")
    @PreAuthorize("hasAuthority('PERM_update:team')")
    public MemberAdmin setActive(@PathVariable UUID id, @Valid @RequestBody ActiveBody body) {
        return service.setActive(id, body.active());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:team')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    @PutMapping("/order")
    @PreAuthorize("hasAuthority('PERM_update:team')")
    public List<MemberAdmin> reorder(@Valid @RequestBody ReorderBody body) {
        return service.reorder(body.ids(), body.was());
    }

    @PutMapping(value = "/{id}/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyAuthority('PERM_create:team','PERM_update:team')")
    public Map<String, Long> setPhoto(@PathVariable UUID id, @RequestParam("file") MultipartFile file) {
        return Map.of("photo_version", service.setPhoto(id, file));
    }

    /** Hidden people too, unlike the public address. */
    @GetMapping("/{id}/photo")
    @PreAuthorize("hasAnyAuthority('PERM_create:team','PERM_update:team','PERM_delete:team')")
    public ResponseEntity<byte[]> photo(@PathVariable UUID id) {
        TeamPhoto photo = service.photo(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.getContentType()))
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePrivate())
                .body(photo.getImage());
    }
}

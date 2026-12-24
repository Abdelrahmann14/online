package com.online.catalog.material;

import com.online.catalog.material.MaterialDtos.MaterialDto;
import com.online.catalog.material.MaterialService.Download;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class MaterialController {

    private final MaterialService service;

    public MaterialController(MaterialService service) {
        this.service = service;
    }

    @GetMapping("/lectures/{lectureId}/materials")
    @PreAuthorize("hasAuthority('PERM_read:courses')")
    public List<MaterialDto> list(@PathVariable UUID lectureId) {
        return service.listByLecture(lectureId);
    }

    @PostMapping("/lectures/{lectureId}/materials")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:lecture:materials')")
    public MaterialDto upload(@PathVariable UUID lectureId,
                              @RequestParam("file") MultipartFile file,
                              @RequestParam(value = "title", required = false) String title,
                              @RequestParam(value = "description", required = false) String description,
                              java.security.Principal principal) {
        return service.upload(lectureId, file, title, description, principal != null ? principal.getName() : "system");
    }

    @DeleteMapping("/materials/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:lecture:materials')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    // Any authenticated user: staff (read:courses) always, students when
    // enrolled in the material's lecture (checked in the service).
    // ?inline=true -> Content-Disposition inline (in-app preview), but only for
    // types a browser renders passively; anything else (HTML, SVG, scripts...,
    // whose content type came from the uploader) is still sent as attachment.
    @GetMapping("/materials/{id}/download")
    public ResponseEntity<Resource> download(@PathVariable UUID id,
                                             @RequestParam(value = "inline", defaultValue = "false") boolean inline,
                                             Authentication auth) {
        boolean staff = auth.getAuthorities().stream()
                .anyMatch(a -> "PERM_read:courses".equals(a.getAuthority()));
        Download d = service.download(id, UUID.fromString(auth.getName()), staff);
        String filename = URLEncoder.encode(MaterialService.downloadName(d.material()), StandardCharsets.UTF_8).replace("+", "%20");
        MediaType type;
        try {
            type = d.material().getFileType() != null ? MediaType.parseMediaType(d.material().getFileType())
                    : MediaType.APPLICATION_OCTET_STREAM;
        } catch (RuntimeException e) {
            type = MediaType.APPLICATION_OCTET_STREAM;
        }
        String disposition = inline && isInlineSafe(type) ? "inline" : "attachment";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename*=UTF-8''" + filename)
                .header("X-Content-Type-Options", "nosniff")
                .contentType(type)
                .body(d.resource());
    }

    private static final Set<String> INLINE_SAFE = Set.of(
            "application/pdf", "text/plain",
            "image/jpeg", "image/png", "image/gif", "image/webp",
            "video/mp4", "video/webm", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav", "audio/webm");

    private static boolean isInlineSafe(MediaType type) {
        return INLINE_SAFE.contains((type.getType() + "/" + type.getSubtype()).toLowerCase());
    }
}

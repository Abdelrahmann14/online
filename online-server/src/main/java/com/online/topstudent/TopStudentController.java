package com.online.topstudent;

import com.online.topstudent.TopStudentDtos.SectionAdmin;
import com.online.topstudent.TopStudentDtos.StudentAdmin;
import com.online.topstudent.TopStudentDtos.StudentChange;
import com.online.topstudent.TopStudentDtos.VisibleBody;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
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

import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** Dashboard management of the top students. Not there at all while the part is set aside. */
@RestController
@ConditionalOnProperty("app.top-students.enabled")
@RequestMapping("/api/top-students")
@PreAuthorize("hasAuthority('PERM_update:top:students')")
public class TopStudentController {

    private final TopStudentService service;

    public TopStudentController(TopStudentService service) {
        this.service = service;
    }

    @GetMapping
    public SectionAdmin all() {
        return service.all();
    }

    @PutMapping("/visible")
    public SectionAdmin show(@Valid @RequestBody VisibleBody body) {
        service.show(body.visible());
        return service.all();
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public StudentAdmin create(@RequestParam("name") String name, @RequestParam("file") MultipartFile file) {
        return service.create(name, file);
    }

    @PutMapping("/{id}")
    public StudentAdmin update(@PathVariable UUID id, @Valid @RequestBody StudentChange change) {
        return service.update(id, change);
    }

    @PutMapping(value = "/{id}/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public StudentAdmin setPhoto(@PathVariable UUID id, @RequestParam("file") MultipartFile file) {
        return service.setPhoto(id, file);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    /** Hidden students too, unlike the public address. */
    @GetMapping("/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable UUID id) {
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_JPEG)
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePrivate())
                .body(service.photo(id));
    }
}

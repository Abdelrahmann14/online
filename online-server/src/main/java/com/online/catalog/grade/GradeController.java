package com.online.catalog.grade;

import com.online.catalog.grade.GradeService.GradeAdmin;
import com.online.catalog.grade.GradeService.GradeBody;
import com.online.catalog.grade.GradeService.ReorderBody;
import jakarta.validation.Valid;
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

import java.util.List;
import java.util.UUID;

/** Grades: any authenticated user reads; only the super admin manages. */
@RestController
@RequestMapping("/api/grades")
public class GradeController {

    private final GradeRepository grades;
    private final GradeService service;

    public GradeController(GradeRepository grades, GradeService service) {
        this.grades = grades;
        this.service = service;
    }

    @GetMapping
    public List<GradeDto> list(@RequestParam(name = "active_only", defaultValue = "false") boolean activeOnly) {
        List<Grade> rows = activeOnly ? grades.findByActiveTrueOrderBySortOrderAsc()
                                      : grades.findAllByOrderBySortOrderAsc();
        return rows.stream().map(GradeDto::of).toList();
    }

    @GetMapping("/manage")
    @PreAuthorize("hasAnyAuthority('PERM_create:grades','PERM_update:grades','PERM_delete:grades')")
    public List<GradeAdmin> manage() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:grades')")
    public GradeDto create(@Valid @RequestBody GradeBody body) {
        return service.create(body);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_update:grades')")
    public GradeDto update(@PathVariable UUID id, @Valid @RequestBody GradeBody body) {
        return service.update(id, body);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:grades')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    @PutMapping("/order")
    @PreAuthorize("hasAuthority('PERM_update:grades')")
    public List<GradeAdmin> reorder(@Valid @RequestBody ReorderBody body) {
        return service.reorder(body.ids());
    }
}

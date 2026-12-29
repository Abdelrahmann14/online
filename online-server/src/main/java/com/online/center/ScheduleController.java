package com.online.center;

import com.online.center.CenterDtos.TimeAdmin;
import com.online.center.CenterDtos.TimeBody;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Dashboard management of the weekly schedule. */
@RestController
@RequestMapping("/api/schedule")
@PreAuthorize("hasAuthority('PERM_update:schedule')")
public class ScheduleController {

    private final CenterService service;

    public ScheduleController(CenterService service) {
        this.service = service;
    }

    @GetMapping
    public List<TimeAdmin> list() {
        return service.times();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void add(@Valid @RequestBody TimeBody body) {
        service.addTime(body);
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void update(@PathVariable UUID id, @Valid @RequestBody TimeBody body) {
        service.updateTime(id, body);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) {
        service.deleteTime(id);
    }
}

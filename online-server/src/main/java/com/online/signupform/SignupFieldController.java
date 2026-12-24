package com.online.signupform;

import com.online.signupform.SignupFieldDtos.FieldAdmin;
import com.online.signupform.SignupFieldDtos.FieldBody;
import com.online.signupform.SignupFieldDtos.ReorderBody;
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

/** Teacher's signup-form builder. */
@RestController
@RequestMapping("/api/signup-fields")
public class SignupFieldController {

    private final SignupFormService service;

    public SignupFieldController(SignupFormService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:signup:fields')")
    public List<FieldAdmin> list() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_update:signup:fields')")
    public FieldAdmin create(@Valid @RequestBody FieldBody body) {
        return service.create(body);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_update:signup:fields')")
    public FieldAdmin update(@PathVariable UUID id, @Valid @RequestBody FieldBody body) {
        return service.update(id, body);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_update:signup:fields')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }

    @PutMapping("/{id}/enabled")
    @PreAuthorize("hasAuthority('PERM_update:signup:fields')")
    public FieldAdmin setEnabled(@PathVariable UUID id, @Valid @RequestBody SignupFieldDtos.EnabledBody body) {
        return service.setEnabled(id, body.enabled());
    }

    @PutMapping("/order")
    @PreAuthorize("hasAuthority('PERM_update:signup:fields')")
    public List<FieldAdmin> reorder(@Valid @RequestBody ReorderBody body) {
        return service.reorder(body.ids());
    }
}

package com.online.catalog.item;

import com.online.catalog.item.ItemDtos.CreateItem;
import com.online.catalog.item.ItemDtos.ItemDto;
import com.online.catalog.item.ItemDtos.Reorder;
import com.online.catalog.item.ItemDtos.UpdateItem;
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

@RestController
@RequestMapping("/api")
public class ItemController {

    private final ItemService service;

    public ItemController(ItemService service) {
        this.service = service;
    }

    @GetMapping("/lectures/{lectureId}/items")
    @PreAuthorize("hasAuthority('PERM_read:lecture:items')")
    public List<ItemDto> list(@PathVariable UUID lectureId) {
        return service.listByLecture(lectureId);
    }

    @PostMapping("/lectures/{lectureId}/items")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:lecture:items')")
    public ItemDto create(@PathVariable UUID lectureId, @Valid @RequestBody CreateItem req) {
        return service.create(lectureId, req);
    }

    @PutMapping("/lectures/{lectureId}/items/reorder")
    @PreAuthorize("hasAuthority('PERM_reorder:lecture:items')")
    public List<ItemDto> reorder(@PathVariable UUID lectureId, @RequestBody Reorder req) {
        return service.reorder(lectureId, req.ordered_ids());
    }

    @GetMapping("/items/{id}")
    @PreAuthorize("hasAuthority('PERM_read:lecture:items')")
    public ItemDto get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PutMapping("/items/{id}")
    @PreAuthorize("hasAuthority('PERM_update:lecture:items')")
    public ItemDto update(@PathVariable UUID id, @Valid @RequestBody UpdateItem req) {
        return service.update(id, req);
    }

    @PutMapping("/items/{id}/publish")
    @PreAuthorize("hasAuthority('PERM_update:lecture:items')")
    public ItemDto setPublished(@PathVariable UUID id, @Valid @RequestBody ItemDtos.SetPublished req) {
        return service.setPublished(id, req.published());
    }

    @DeleteMapping("/items/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:lecture:items')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }
}

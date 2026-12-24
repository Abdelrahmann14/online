package com.online.birthday;

import com.online.birthday.BirthdayGiftService.BirthdayGift;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** The signed-in student's birthday gift box (see BirthdayGiftService). */
@RestController
@RequestMapping("/api/birthday-gift")
public class BirthdayGiftController {

    private final BirthdayGiftService service;

    public BirthdayGiftController(BirthdayGiftService service) {
        this.service = service;
    }

    /** 200 with the gift while there is one to show; 204 otherwise. */
    @GetMapping
    public ResponseEntity<BirthdayGift> current(@AuthenticationPrincipal String userId) {
        return service.current(UUID.fromString(userId))
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/open")
    public BirthdayGift open(@AuthenticationPrincipal String userId) {
        return service.open(UUID.fromString(userId));
    }
}

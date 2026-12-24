package com.online.push;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

/**
 * Device notifications for the signed-in account. Every account has a bell
 * (students) or an inbox badge (staff), so every account may subscribe; what
 * it receives is decided where the notices come from (PushDispatcher).
 */
@RestController
@RequestMapping("/api/push")
@Tag(name = "Push")
public class PushController {

    private final PushService push;

    public PushController(PushService push) {
        this.push = push;
    }

    @GetMapping("/config")
    @Operation(summary = "Whether device notifications are on, and the key to subscribe with")
    public Map<String, Object> config() {
        return push.enabled()
                ? Map.of("enabled", true, "public_key", push.publicKey())
                : Map.of("enabled", false);
    }

    /** The browser's PushSubscription.toJSON(), as is. */
    @PostMapping("/subscriptions")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Register this browser for the account's notifications")
    public void subscribe(@RequestBody SubscriptionRequest body, @AuthenticationPrincipal String userId) {
        Keys k = body.keys() == null ? new Keys(null, null) : body.keys();
        push.subscribe(UUID.fromString(userId), body.endpoint(), k.p256dh(), k.auth());
    }

    @PostMapping("/subscriptions/remove")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Stop this browser receiving the account's notifications")
    public void unsubscribe(@RequestBody SubscriptionRequest body, @AuthenticationPrincipal String userId) {
        push.unsubscribe(UUID.fromString(userId), body.endpoint());
    }

    public record SubscriptionRequest(String endpoint, Keys keys) {}

    public record Keys(String p256dh, String auth) {}
}

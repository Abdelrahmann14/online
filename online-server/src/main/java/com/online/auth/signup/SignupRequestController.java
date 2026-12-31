package com.online.auth.signup;

import com.online.auth.signup.SignupRequestDtos.Approve;
import com.online.auth.signup.SignupRequestDtos.Reject;
import com.online.auth.signup.SignupRequestDtos.RequestRow;
import com.online.auth.signup.SignupRequestDtos.Settings;
import com.online.auth.signup.SignupSettings.Change;
import com.online.auth.signup.SignupSettings.Rules;
import com.online.whatsapp.WhatsAppClient;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Staff's side of new accounts: who is waiting, the decision, and the rules. */
@RestController
@RequestMapping("/api/signup-requests")
public class SignupRequestController {

    /** A number is linked, even if it is away for a moment. */
    private static final Set<String> LINKED = Set.of("connected", "reconnecting", "resting");

    private final SignupRequestService service;
    private final SignupSettings settings;
    private final WhatsAppClient whatsapp;

    public SignupRequestController(SignupRequestService service, SignupSettings settings, WhatsAppClient whatsapp) {
        this.service = service;
        this.settings = settings;
        this.whatsapp = whatsapp;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:signup:requests')")
    public Page<RequestRow> list(@RequestParam(defaultValue = "pending") String status,
                                 @RequestParam(required = false) String q,
                                 @PageableDefault(size = 10) Pageable page) {
        return service.list(status, q, page);
    }

    /** The sidebar's number. */
    @GetMapping("/count")
    @PreAuthorize("hasAuthority('PERM_read:signup:requests')")
    public Map<String, Long> count() {
        return Map.of("count", service.waiting());
    }

    @PostMapping("/approve")
    @PreAuthorize("hasAuthority('PERM_approve:signup:requests')")
    public Map<String, Integer> approve(@Valid @RequestBody Approve req, @AuthenticationPrincipal String staff) {
        return Map.of("approved", service.approve(req.ids(), req.from(), UUID.fromString(staff), linked()));
    }

    @PostMapping("/{id}/reject")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_approve:signup:requests')")
    public void reject(@PathVariable UUID id, @Valid @RequestBody Reject req, @AuthenticationPrincipal String staff) {
        service.reject(id, req.reason(), UUID.fromString(staff), linked());
    }

    /** Asked here, not in the service: no transaction may wait for the bridge. */
    private boolean linked() {
        return LINKED.contains(whatsapp.status().state());
    }

    @GetMapping("/settings")
    @PreAuthorize("hasAnyAuthority('PERM_read:signup:requests', 'PERM_update:signup:settings', 'PERM_update:whatsapp')")
    public Settings settings() {
        return view(settings.get());
    }

    @PutMapping("/settings")
    @PreAuthorize("hasAuthority('PERM_update:signup:settings')")
    public Settings setSettings(@RequestBody Change req) {
        return view(settings.set(req));
    }

    private Settings view(Rules r) {
        WhatsAppClient.Status number = whatsapp.status();
        return new Settings(r.verify_whatsapp(), r.review_requests(), number.checking(), number.resting_until(), service.waiting());
    }
}

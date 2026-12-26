package com.online.whatsapp;

import com.online.common.exception.BusinessRuleException;
import com.online.whatsapp.WhatsAppClient.Status;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.function.Supplier;

/** Linking the platform's WhatsApp number from the dashboard (QR scan). */
@RestController
@RequestMapping("/api/whatsapp")
@PreAuthorize("hasAuthority('PERM_update:whatsapp')")
public class WhatsAppController {

    private final WhatsAppClient client;

    public WhatsAppController(WhatsAppClient client) {
        this.client = client;
    }

    @GetMapping
    public Status status() {
        return client.status();
    }

    /** Starts linking; the code to scan then appears in {@link #status}. */
    @PostMapping("/link")
    public Status link() {
        return reach(client::link);
    }

    @PostMapping("/unlink")
    public Status unlink() {
        return reach(client::unlink);
    }

    private static Status reach(Supplier<Status> call) {
        try {
            return call.get();
        } catch (WhatsAppException e) {
            throw new BusinessRuleException(HttpStatus.SERVICE_UNAVAILABLE,
                    "خدمة الواتساب لا تعمل على الخادم. شغّلها ثم حاول مرة أخرى");
        }
    }
}

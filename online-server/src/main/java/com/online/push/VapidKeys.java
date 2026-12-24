package com.online.push;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.security.GeneralSecurityException;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;

/**
 * The server's Web Push identity (RFC 8292): one P-256 key pair for the whole
 * platform. Browsers subscribe with the public half, and every message carries
 * a token signed with the private half.
 *
 * <p>The pair must not change once devices have subscribed: a new pair
 * orphans every subscription, and each device has to subscribe again (the app
 * does that by itself the next time it opens). With either half missing, or
 * the two not belonging together, device notifications are off.
 */
@Slf4j
@Component
public class VapidKeys {

    private final String publicKey;
    private final ECPrivateKey privateKey;
    private final String subject;

    public VapidKeys(PushProperties props) {
        ECPrivateKey priv = null;
        String pub = null;
        if (!props.vapidPublicKey().isBlank() && !props.vapidPrivateKey().isBlank()) {
            try {
                ECPublicKey p = WebPushCrypto.publicKey(WebPushCrypto.unb64(props.vapidPublicKey()));
                ECPrivateKey k = WebPushCrypto.privateKey(WebPushCrypto.unb64(props.vapidPrivateKey()));
                if (WebPushCrypto.matches(k, p)) {
                    priv = k;
                    pub = WebPushCrypto.b64(WebPushCrypto.uncompressed(p));
                } else {
                    log.error("Device notifications off: the two VAPID keys are not one pair");
                }
            } catch (GeneralSecurityException | IllegalArgumentException e) {
                // The message names the problem, never the key.
                log.error("Device notifications off: a VAPID key could not be read ({})",
                        e.getClass().getSimpleName());
            }
        } else {
            log.info("Device notifications off: no VAPID keys configured");
        }
        this.publicKey = pub;
        this.privateKey = priv;
        this.subject = props.subject().isBlank() ? "mailto:push@online.invalid" : props.subject().strip();
    }

    public boolean enabled() {
        return privateKey != null;
    }

    /** The application server key browsers subscribe with, base64url. */
    public String publicKey() {
        return publicKey;
    }

    ECPrivateKey privateKey() {
        return privateKey;
    }

    String subject() {
        return subject;
    }
}

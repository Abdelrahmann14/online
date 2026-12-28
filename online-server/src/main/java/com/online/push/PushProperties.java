package com.online.push;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Device notifications (Web Push). The VAPID pair is base64url as every Web
 * Push tool prints it: the public key as the 65-byte uncompressed P-256 point,
 * the private key as its 32-byte scalar. Either one blank = device
 * notifications off; the bells inside the platform work as before.
 *
 * @param subject a contact the push services may use, mailto: or https:
 */
@ConfigurationProperties(prefix = "app.push")
public record PushProperties(String vapidPublicKey, String vapidPrivateKey, String subject) {
    public PushProperties {
        if (vapidPublicKey == null) vapidPublicKey = "";
        if (vapidPrivateKey == null) vapidPrivateKey = "";
        if (subject == null) subject = "";
    }

    /** A record prints all it holds; the private key must never reach a log. */
    @Override
    public String toString() {
        return "PushProperties[configured=" + (!vapidPublicKey.isBlank() && !vapidPrivateKey.isBlank()) + "]";
    }
}

package com.online.push;

import com.online.common.exception.BusinessRuleException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Device notifications: keeps each browser's push address and delivers a
 * message to the addresses an account has.
 *
 * <p>Delivery is best effort by design. The bell already holds the notice, so
 * a push service that is down or slow costs a device banner, never the notice
 * itself; nothing here retries.
 */
@Slf4j
@Service
public class PushService {

    /** A phone, a laptop and a few browsers; past this the oldest go. */
    static final int MAX_PER_ACCOUNT = 10;

    /**
     * The longest body a device is sent. A push message is capped at about
     * 4 KB after encryption and an Arabic letter is two bytes; tapping the
     * notice opens the screen holding all of it.
     */
    static final int MAX_BODY = 300;

    /** The longest address kept, in bytes: real ones are well under 1000 (V53 holds the same limit). */
    static final int MAX_ENDPOINT = 2000;

    /** How long a push service keeps trying a device that is off. */
    private static final int TTL_SECONDS = 24 * 60 * 60;

    /**
     * The push services browsers actually use: Chrome and Android (Google),
     * Firefox (Mozilla), Edge (Microsoft) and Safari (Apple).
     *
     * <p>The server POSTs to whatever address a browser hands it, so without
     * this list any signed-in account could point the server at an internal
     * address (SSRF). An address outside it is refused on the way in.
     */
    private static final Set<String> HOSTS = Set.of("fcm.googleapis.com", "android.googleapis.com",
            "web.push.apple.com");
    private static final Set<String> HOST_SUFFIXES = Set.of(".push.services.mozilla.com",
            ".notify.windows.com", ".push.apple.com");

    private final PushSubscriptionRepository repo;
    private final VapidKeys keys;
    private final ObjectMapper json;
    private final RestClient http;

    public PushService(PushSubscriptionRepository repo, VapidKeys keys, ObjectMapper json, RestClient.Builder http) {
        this.repo = repo;
        this.keys = keys;
        this.json = json;
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build());
        factory.setReadTimeout(Duration.ofSeconds(10));
        this.http = http.requestFactory(factory).build();
    }

    public boolean enabled() {
        return keys.enabled();
    }

    public String publicKey() {
        return keys.publicKey();
    }

    /**
     * Stores (or moves to this account) one browser's address. The app sends it
     * every time it opens, so a device whose address changed heals itself.
     */
    @Transactional
    public void subscribe(UUID userId, String endpoint, String p256dh, String auth) {
        if (endpoint == null || endpoint.getBytes(StandardCharsets.UTF_8).length > MAX_ENDPOINT || !allowed(endpoint)) {
            throw new BusinessRuleException("هذا المتصفح لا يدعم إشعارات الجهاز");
        }
        byte[] key;
        byte[] secret;
        try {
            key = WebPushCrypto.unb64(p256dh);
            WebPushCrypto.publicKey(key);
            secret = WebPushCrypto.unb64(auth);
            if (secret.length != 16) {
                throw new GeneralSecurityException("auth secret is not 16 bytes");
            }
        } catch (GeneralSecurityException | RuntimeException e) {
            throw new BusinessRuleException("تعذّر تفعيل الإشعارات على هذا الجهاز");
        }

        // One upsert, so two tabs subscribing at once can't collide on the
        // unique endpoint. A device that changes hands starts from now: the new
        // account's older notices are already in its bell.
        // The keys are kept as read, not as sent: decoding skips padding, however much of it came.
        repo.upsert(userId, endpoint, WebPushCrypto.b64(key), WebPushCrypto.b64(secret));
        repo.deleteSignedOut(userId);
        repo.keepNewest(userId, MAX_PER_ACCOUNT);
    }

    /** This browser stops receiving this account's notices (sign-out). */
    @Transactional
    public void unsubscribe(UUID userId, String endpoint) {
        if (endpoint != null) {
            repo.deleteMine(endpoint, userId);
        }
    }

    /** The devices the account is signed in on now. */
    public List<PushSubscription> devices(UUID userId) {
        return repo.signedIn(userId);
    }

    /** Delivers one message to every device of one account. */
    public void send(UUID userId, Message message) {
        if (!keys.enabled()) {
            return;
        }
        for (PushSubscription s : devices(userId)) {
            send(s, message);
        }
    }

    /**
     * What the service worker shows (online-web public/sw.js).
     *
     * @param link  the in-app path a tap opens
     * @param state router state for that path (opens a panel), or null
     * @param tag   a newer message with the same tag replaces the older one in the tray
     * @param unread the bell's count, for the app icon badge
     */
    public record Message(String title, String body, String link, Map<String, Object> state, String tag, long unread) {}

    /** Delivers one message to one device. */
    public void send(PushSubscription s, Message message) {
        if (!keys.enabled()) {
            return;
        }
        byte[] payload;
        try {
            payload = payload(message).getBytes(StandardCharsets.UTF_8);
        } catch (JsonProcessingException e) {
            log.warn("Push payload failed: {}", e.getMessage());
            return;
        }
        URI uri = URI.create(s.getEndpoint());
        String host = uri.getHost();
        try {
            byte[] body = WebPushCrypto.encrypt(payload, WebPushCrypto.unb64(s.getP256dh()),
                    WebPushCrypto.unb64(s.getAuth()));
            String jwt = WebPushCrypto.vapidJwt("https://" + host, keys.subject(),
                    Instant.now().plusSeconds(12 * 60 * 60).getEpochSecond(), keys.privateKey());

            int status = http.post().uri(uri)
                    .header("TTL", Integer.toString(TTL_SECONDS))
                    .header("Urgency", "high")
                    .header("Content-Encoding", "aes128gcm")
                    .header("Authorization", "vapid t=" + jwt + ", k=" + keys.publicKey())
                    .contentType(MediaType.APPLICATION_OCTET_STREAM)
                    .body(body)
                    .exchange((req, res) -> res.getStatusCode().value());

            if (status == 404 || status == 410) {
                // The browser unsubscribed, or the app was removed: the address
                // will never work again.
                repo.deleteByEndpoint(s.getEndpoint());
            } else if (status >= 400) {
                log.warn("Push service {} answered {}", host, status);
            }
        } catch (GeneralSecurityException | RestClientException | IllegalArgumentException e) {
            log.warn("Push to {} failed: {}", host, e.getClass().getSimpleName());
        }
    }

    /** Plain map keys, which the API's snake_case naming leaves alone. */
    String payload(Message m) throws JsonProcessingException {
        String body = m.body() == null ? "" : m.body().strip();
        if (body.length() > MAX_BODY) {
            // Not through the middle of an emoji, which would arrive as a question mark.
            int end = Character.isHighSurrogate(body.charAt(MAX_BODY - 2)) ? MAX_BODY - 2 : MAX_BODY - 1;
            body = body.substring(0, end) + "…";
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("title", m.title());
        out.put("body", body);
        out.put("link", m.link());
        if (m.state() != null) out.put("state", m.state());
        if (m.tag() != null) out.put("tag", m.tag());
        out.put("unread", m.unread());
        return json.writeValueAsString(out);
    }

    /** HTTPS on the default port, to one of the known push services. */
    static boolean allowed(String endpoint) {
        try {
            URI uri = URI.create(endpoint);
            String host = uri.getHost();
            if (!"https".equals(uri.getScheme()) || host == null || uri.getUserInfo() != null
                    || (uri.getPort() != -1 && uri.getPort() != 443)) {
                return false;
            }
            String h = host.toLowerCase(Locale.ROOT);
            return HOSTS.contains(h) || HOST_SUFFIXES.stream().anyMatch(h::endsWith);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}

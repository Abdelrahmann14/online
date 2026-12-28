package com.online.push;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.catalog.browse.CatalogDtos.Notice;
import com.online.common.exception.BusinessRuleException;
import com.online.push.PushService.Message;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class PushServiceTest {

    // The browser's side of the worked example in RFC 8291.
    private static final String P256DH =
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private static final String AUTH = "BTBZMqHH6r4Tts7J_aSIgg";

    private final PushSubscriptionRepository repo = mock(PushSubscriptionRepository.class);

    private PushService service(VapidKeys keys) {
        return new PushService(repo, keys, new ObjectMapper(), RestClient.builder());
    }

    @Test
    void anAddressTooLongForItsIndexIsRefusedNotAServerError() {
        PushService push = service(null);
        UUID user = UUID.randomUUID();
        String start = "https://fcm.googleapis.com/fcm/send/";
        assertThatThrownBy(() -> push.subscribe(user, start + "a".repeat(2000), P256DH, AUTH))
                .isInstanceOf(BusinessRuleException.class);
        // Counted in bytes, as the index does.
        assertThatThrownBy(() -> push.subscribe(user, start + "ش".repeat(1000), P256DH, AUTH))
                .isInstanceOf(BusinessRuleException.class);
        verifyNoInteractions(repo);
        push.subscribe(user, start + "a".repeat(1000), P256DH, AUTH);
        verify(repo).upsert(user, start + "a".repeat(1000), P256DH, AUTH);
    }

    @Test
    void keysAreKeptAsReadWhateverPaddingCameWithThem() {
        UUID user = UUID.randomUUID();
        service(null).subscribe(user, "https://web.push.apple.com/x", P256DH + "=".repeat(5000), " " + AUTH + "== ");
        verify(repo).upsert(user, "https://web.push.apple.com/x", P256DH, AUTH);
        verify(repo).deleteSignedOut(user);
        verify(repo).keepNewest(user, PushService.MAX_PER_ACCOUNT);
    }

    @Test
    void aCutNeverSplitsAnEmoji() throws Exception {
        String body = "a".repeat(PushService.MAX_BODY - 2) + "😀" + "b".repeat(50);
        String json = service(null).payload(new Message("ت", body, "/user", null, null, 1));
        assertThat(new ObjectMapper().readTree(json).get("body").asText())
                .isEqualTo("a".repeat(PushService.MAX_BODY - 2) + "…");
    }

    /** A push service that is broken, slow to refuse or gone costs that device its banner and nothing else. */
    @Test
    void onlyAnAddressThatIsGoneIsForgotten() throws Exception {
        KeyPairGenerator gen = KeyPairGenerator.getInstance("EC");
        gen.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair pair = gen.generateKeyPair();
        byte[] scalar = ((ECPrivateKey) pair.getPrivate()).getS().toByteArray();
        byte[] fixed = new byte[32];
        int n = Math.min(32, scalar.length);
        System.arraycopy(scalar, scalar.length - n, fixed, 32 - n, n);
        PushProperties props = new PushProperties(
                WebPushCrypto.b64(WebPushCrypto.uncompressed((ECPublicKey) pair.getPublic())), WebPushCrypto.b64(fixed), "");
        assertThat(props.toString()).doesNotContain(props.vapidPrivateKey());
        PushService push = service(new VapidKeys(props));

        AtomicInteger answer = new AtomicInteger();
        List<String> authorization = new CopyOnWriteArrayList<>();
        HttpServer pushService = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        pushService.createContext("/", x -> {
            authorization.add(x.getRequestHeaders().getFirst("Authorization"));
            x.getRequestBody().readAllBytes();
            x.sendResponseHeaders(answer.get(), -1);
            x.close();
        });
        pushService.start();
        PushSubscription device = new PushSubscription();
        device.setEndpoint("http://127.0.0.1:" + pushService.getAddress().getPort() + "/device");
        device.setP256dh(P256DH);
        device.setAuth(AUTH);
        Message m = new Message("ت", "نص", "/user", null, null, 1);
        try {
            for (int status : new int[] {201, 429, 500, 403}) {
                answer.set(status);
                push.send(device, m);
            }
            verify(repo, never()).deleteByEndpoint(any());
            answer.set(410);
            push.send(device, m);
            verify(repo).deleteByEndpoint(device.getEndpoint());
        } finally {
            pushService.stop(0);
        }
        push.send(device, m); // nobody listens there any more: no exception
        assertThat(authorization).hasSize(5).allMatch(a -> a.startsWith("vapid t=") && !a.contains(props.vapidPrivateKey()));
    }

    @Test
    void onlyKnownPushServicesOverHttps() {
        assertThat(PushService.allowed("https://fcm.googleapis.com/fcm/send/abc")).isTrue();
        assertThat(PushService.allowed("https://updates.push.services.mozilla.com/wpush/v2/x")).isTrue();
        assertThat(PushService.allowed("https://wns2-db5p.notify.windows.com/w/?token=x")).isTrue();
        assertThat(PushService.allowed("https://web.push.apple.com/QGx")).isTrue();

        assertThat(PushService.allowed("http://fcm.googleapis.com/fcm/send/abc")).isFalse();
        assertThat(PushService.allowed("https://fcm.googleapis.com:8443/x")).isFalse();
        assertThat(PushService.allowed("https://user@fcm.googleapis.com/x")).isFalse();
        assertThat(PushService.allowed("https://evilfcm.googleapis.com.attacker.net/x")).isFalse();
        assertThat(PushService.allowed("https://notify.windows.com.evil.io/x")).isFalse();
        assertThat(PushService.allowed("https://169.254.169.254/latest")).isFalse();
        assertThat(PushService.allowed("https://localhost/api")).isFalse();
        assertThat(PushService.allowed("not a url")).isFalse();
    }

    @Test
    void payloadCarriesWhatTheServiceWorkerReadsAndCutsLongBodies() throws Exception {
        PushService push = new PushService(null, null, new ObjectMapper(), RestClient.builder());

        String json = push.payload(new Message("رد", "سلام", "/user/lectures/1",
                Map.of("questionsFor", Map.of("itemId", "x")), "reply:x", 3));
        assertThat(json).isEqualTo("{\"title\":\"رد\",\"body\":\"سلام\",\"link\":\"/user/lectures/1\","
                + "\"state\":{\"questionsFor\":{\"itemId\":\"x\"}},\"tag\":\"reply:x\",\"unread\":3}");

        String cut = push.payload(new Message("ت", "ا".repeat(5000), "/user", null, null, 1));
        String body = new ObjectMapper().readTree(cut).get("body").asText();
        assertThat(body).hasSize(PushService.MAX_BODY).endsWith("…");
        // Fits one 4096-byte record with room to spare once encrypted.
        assertThat(cut.getBytes(StandardCharsets.UTF_8).length).isLessThan(3000);
    }

    @Test
    void oneNoticeReadsLikeTheBellAndSeveralBecomeASummary() {
        UUID lecture = UUID.randomUUID();
        UUID course = UUID.randomUUID();
        Notice paid = notice("lecture", lecture, "الدرس الأول", null, course, new BigDecimal("50"), false);
        Notice video = notice("item", UUID.randomUUID(), "شرح", "video", course, null, true);

        Message one = PushDispatcher.noticeMessage(List.of(paid), 2);
        assertThat(one.title()).isEqualTo("محاضرة جديدة");
        assertThat(one.body()).isEqualTo("«الدرس الأول» في كورس كورس");
        // Not bought yet: its course page, where it can be bought.
        assertThat(one.link()).isEqualTo("/user/courses/" + course);
        assertThat(one.unread()).isEqualTo(2);

        Message two = PushDispatcher.noticeMessage(List.of(paid, video), 2);
        assertThat(two.title()).isEqualTo("عنصران جديدان");
        assertThat(two.body()).isEqualTo("«الدرس الأول»، «شرح»");
        assertThat(two.tag()).isEqualTo("notices");

        assertThat(PushDispatcher.count(3)).isEqualTo("3 عناصر جديدة");
        assertThat(PushDispatcher.count(10)).isEqualTo("10 عناصر جديدة");
        assertThat(PushDispatcher.count(11)).isEqualTo("11 عنصرًا جديدًا");
        assertThat(PushDispatcher.count(100)).isEqualTo("100 عنصر جديد");
        assertThat(PushDispatcher.count(103)).isEqualTo("103 عناصر جديدة");
    }

    private static Notice notice(String kind, UUID id, String title, String itemType, UUID course,
                                 BigDecimal price, boolean enrolled) {
        return new Notice(kind, id, title, itemType, UUID.randomUUID(), "المحاضرة", course, "كورس", "online",
                price, Instant.now(), enrolled, false);
    }
}

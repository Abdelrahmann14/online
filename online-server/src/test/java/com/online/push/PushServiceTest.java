package com.online.push;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.catalog.browse.CatalogDtos.Notice;
import com.online.push.PushService.Message;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class PushServiceTest {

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

package com.online.whatsapp;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Messages that must arrive even when WhatsApp is not linked right now: they
 * are stored with the change that caused them and sent after it commits, one at
 * a time. While the number is unlinked they wait; a refused one is tried again
 * a few times. (Codes don't come here: a late code is useless.)
 */
@Slf4j
@Component
public class WhatsAppOutbox {

    static final int MAX_ATTEMPTS = 5;

    private record Queued() {}

    private final NamedParameterJdbcTemplate jdbc;
    private final WhatsAppClient client;
    private final ApplicationEventPublisher events;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "whatsapp-outbox");
        t.setDaemon(true);
        return t;
    });

    public WhatsAppOutbox(NamedParameterJdbcTemplate jdbc, WhatsAppClient client, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.client = client;
        this.events = events;
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    /** Call inside the transaction of the change the message is about. */
    public void add(UUID userId, String phone, String kind, String body) {
        jdbc.update("""
                insert into whatsapp_message (id, user_id, phone, kind, body, status)
                values (:id, :user, :phone, :kind, :body, 'queued')""", new MapSqlParameterSource()
                .addValue("id", UUID.randomUUID()).addValue("user", userId).addValue("phone", phone)
                .addValue("kind", kind).addValue("body", body));
        events.publishEvent(new Queued());
    }

    @TransactionalEventListener
    void onQueued(Queued e) {
        worker.execute(this::sendWaiting);
    }

    /** Picks up what waited for the number to be linked, and retries. */
    @Scheduled(fixedDelay = 30_000, initialDelay = 20_000)
    void everyHalfMinute() {
        Boolean waiting = jdbc.queryForObject("""
                select exists (select 1 from whatsapp_message where status = 'queued' and next_try_at <= now())""",
                Map.of(), Boolean.class);
        if (Boolean.TRUE.equals(waiting) && client.status().connected()) worker.execute(this::sendWaiting);
    }

    /** Runs on the single worker thread only. */
    void sendWaiting() {
        try {
            while (!Thread.currentThread().isInterrupted() && sendNext()) {
                // next one
            }
        } catch (RuntimeException ex) {
            log.warn("WhatsApp outbox stopped for now: {}", ex.getMessage());
        }
    }

    /** False = nothing (more) to do now. */
    private boolean sendNext() {
        // Taken before sending: if the server dies mid-send the message is
        // tried again later instead of being lost.
        List<Map<String, Object>> rows = jdbc.queryForList("""
                update whatsapp_message set attempts = attempts + 1,
                       next_try_at = now() + make_interval(mins => attempts * attempts + 1)
                 where id = (select id from whatsapp_message
                              where status = 'queued' and next_try_at <= now()
                              order by created_at limit 1 for update skip locked)
                returning id, phone, body, attempts""", Map.of());
        if (rows.isEmpty()) return false;
        Map<String, Object> m = rows.get(0);
        MapSqlParameterSource id = new MapSqlParameterSource("id", m.get("id"));
        try {
            client.send((String) m.get("phone"), (String) m.get("body"));
            jdbc.update("update whatsapp_message set status = 'sent', sent_at = now(), error = null where id = :id", id);
        } catch (WhatsAppException e) {
            switch (e.reason()) {
                case NOT_CONNECTED -> {
                    // Not this message's fault: it keeps its turn and its tries.
                    jdbc.update("""
                            update whatsapp_message set attempts = attempts - 1, next_try_at = now(), error = 'not_connected'
                             where id = :id""", id);
                    return false;
                }
                case NOT_ON_WHATSAPP -> fail(id, "not_on_whatsapp");
                default -> {
                    String error = e.reason().name().toLowerCase();
                    if (((Number) m.get("attempts")).intValue() >= MAX_ATTEMPTS) fail(id, error);
                    else jdbc.update("update whatsapp_message set error = :e where id = :id", id.addValue("e", error));
                }
            }
        }
        return true;
    }

    private void fail(MapSqlParameterSource id, String error) {
        jdbc.update("update whatsapp_message set status = 'failed', error = :e where id = :id", id.addValue("e", error));
    }
}

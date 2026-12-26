package com.online.whatsapp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.whatsapp.WhatsAppException.Reason;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;

/** Calls to the WhatsApp bridge on this machine (online-whatsapp/internal/wa/http.go). */
@Component
public class WhatsAppClient {

    /**
     * The linked number's state as the dashboard shows it. {@code state}:
     * off | starting | qr | connected | reconnecting | resting, or "down" when
     * the bridge itself doesn't answer. {@code qr} is a data: image.
     *
     * @param resting_until WhatsApp asked for a rest: no number is checked before it
     * @param used_hour     numbers asked about in the last hour, of {@code cap_hour}
     */
    public record Status(String state, String problem, String qr, String phone, String name, String since,
                         String resting_until, int used_hour, int cap_hour) {
        static final Status DOWN = new Status("down", null, null, null, null, null, null, 0, 0);

        /** Messages go out. */
        public boolean connected() {
            return "connected".equals(state);
        }

        /** New numbers can be checked, so students can sign up while the check is on. */
        public boolean checking() {
            return connected() && resting_until == null;
        }
    }

    private final RestClient http;
    private final ObjectMapper json;
    private final boolean configured;

    public WhatsAppClient(WhatsAppProperties props, RestClient.Builder builder, ObjectMapper json) {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(2)).build());
        // Longer than the bridge's own waits (its turn, the question, the send), so its answer is the one we get.
        factory.setReadTimeout(Duration.ofSeconds(80));
        this.http = builder.baseUrl(props.url()).requestFactory(factory).defaultHeader("X-Key", props.key()).build();
        this.json = json;
        this.configured = !props.key().isBlank();
    }

    /** Never throws: a service that is down is a state to show. */
    public Status status() {
        try {
            return toStatus(call(HttpMethod.GET, "/status", null));
        } catch (WhatsAppException e) {
            return Status.DOWN;
        }
    }

    public Status link() {
        return toStatus(call(HttpMethod.POST, "/link", Map.of()));
    }

    public Status unlink() {
        return toStatus(call(HttpMethod.POST, "/unlink", Map.of()));
    }

    /** Which of these mobiles (01xxxxxxxxx) are on WhatsApp. A null answer: WhatsApp
     *  gives no word about that number (about one in a thousand), which is not a "no". */
    public Map<String, Boolean> check(Collection<String> numbers) {
        JsonNode found = call(HttpMethod.POST, "/check", Map.of("numbers", numbers)).path("numbers");
        Map<String, Boolean> out = new LinkedHashMap<>();
        for (String n : numbers) {
            if (!found.has(n)) throw new WhatsAppException(Reason.FAILED);
            out.put(n, found.get(n).isBoolean() ? found.get(n).booleanValue() : null);
        }
        return out;
    }

    /** Returns once WhatsApp took the message; throws when it surely did not go. */
    public void send(String number, String text) {
        call(HttpMethod.POST, "/send", Map.of("to", number, "text", text));
    }

    private JsonNode call(HttpMethod method, String path, Object body) {
        if (!configured) throw new WhatsAppException(Reason.NOT_CONNECTED);
        try {
            RestClient.RequestBodySpec req = http.method(method).uri(path);
            if (body != null) req.contentType(MediaType.APPLICATION_JSON).body(json.writeValueAsBytes(body));
            return req.exchange((rq, res) -> {
                JsonNode answer = json.readTree(res.getBody());
                if (res.getStatusCode().is2xxSuccessful()) return answer;
                throw new WhatsAppException(switch (answer.path("code").asText()) {
                    case "not_connected" -> Reason.NOT_CONNECTED;
                    case "resting" -> Reason.RESTING;
                    case "limit", "busy" -> Reason.BUSY;
                    case "not_on_whatsapp" -> Reason.NOT_ON_WHATSAPP;
                    case "refused" -> Reason.REFUSED;
                    default -> Reason.FAILED;
                });
            });
        } catch (ResourceAccessException e) {
            // Could not connect at all, or no answer in time.
            throw new WhatsAppException(e.getCause() instanceof java.net.ConnectException
                    || e.getCause() instanceof java.net.http.HttpConnectTimeoutException
                    ? Reason.NOT_CONNECTED : Reason.FAILED);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new WhatsAppException(Reason.FAILED);
        }
    }

    private static Status toStatus(JsonNode n) {
        return new Status(n.path("state").asText("down"), text(n, "problem"), text(n, "qr"), text(n, "phone"),
                text(n, "name"), text(n, "since"), text(n, "resting_until"), n.path("used_hour").asInt(),
                n.path("cap_hour").asInt());
    }

    private static String text(JsonNode n, String field) {
        return n.hasNonNull(field) ? n.get(field).asText() : null;
    }
}

package com.online.whatsapp;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.exception.TooManyAttemptsException;
import com.online.whatsapp.WhatsAppException.Reason;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Proves a mobile number belongs to whoever typed it: it is on WhatsApp, and
 * the six digits sent there come back within a minute. Used by the signup, by a
 * student changing their number, and by one who forgot the password.
 *
 * <p>Nothing is sent inside a transaction: a slow WhatsApp must not hold a
 * database connection.
 */
@Service
public class PhoneCodeService {

    /** How long a code works; a new one can be asked for after it. */
    public static final Duration VALID = Duration.ofSeconds(60);
    /** Typed in the last second still counts after the trip here. */
    private static final Duration GRACE = Duration.ofSeconds(5);
    /** The whole verification, codes and all. */
    static final Duration LIFE = Duration.ofMinutes(30);
    static final int MAX_WRONG = 5;
    static final int MAX_SENDS = 5;
    /** Codes one number, or one account, may be sent. */
    static final int PER_HOUR = 5;
    static final int PER_DAY = 10;

    public enum Purpose { signup, phone, reset }

    /** What the page needs to ask for the code. {@code seconds} = left for this code. */
    public record CodeSent(UUID id, String phone, long seconds, int sends_left) {}

    /** A number that proved itself. {@code form} is what {@link #start} was given. */
    public record Proven(UUID id, UUID userId, String phone, String form) {}

    /** {@code age}: seconds since the code went out, by the database's clock. */
    private record Row(UUID id, UUID userId, String phone, String form, String hash, double age,
                       int attempts, int sends) {
        long secondsLeft() {
            return Math.max(0, (long) Math.ceil(VALID.toSeconds() - age));
        }
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final WhatsAppClient whatsapp;
    private final WhatsAppProperties props;
    private final TransactionTemplate tx;
    private final SecureRandom random = new SecureRandom();

    public PhoneCodeService(NamedParameterJdbcTemplate jdbc, WhatsAppClient whatsapp, WhatsAppProperties props,
                            PlatformTransactionManager txManager) {
        this.jdbc = jdbc;
        this.whatsapp = whatsapp;
        this.props = props;
        this.tx = new TransactionTemplate(txManager);
    }

    /** For showing while the form is filled in, so it never throws: null = no word about it. */
    public Boolean onWhatsApp(String phone) {
        try {
            return whatsapp.check(List.of(phone)).get(phone);
        } catch (WhatsAppException e) {
            return null; // sending the form asks again, and says why it can't
        }
    }

    /** Refuses the numbers ({field: number}) that are not on WhatsApp, each under its own field. */
    public void requireOnWhatsApp(Map<String, String> numbers) {
        Map<String, Boolean> found;
        try {
            found = whatsapp.check(new LinkedHashSet<>(numbers.values()));
        } catch (WhatsAppException e) {
            throw unavailable(e.reason() == Reason.BUSY
                    ? "عدد المسجّلين الآن كبير. حاول مرة أخرى بعد قليل"
                    : "تعذّر التأكد من رقمك على واتساب الآن. حاول بعد قليل");
        }
        Map<String, String> errors = new LinkedHashMap<>();
        numbers.forEach((field, n) -> {
            // No word about a number is not a "no": the student's own still has to answer the code.
            if (Boolean.FALSE.equals(found.get(n))) errors.put(field, "هذا الرقم غير مسجّل على واتساب. اكتب رقمًا عليه واتساب");
        });
        if (!errors.isEmpty()) throw new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, errors);
    }

    /** Sends the first code. A new number was checked by {@link #requireOnWhatsApp} first. */
    public CodeSent start(Purpose purpose, UUID userId, String phone, String form) {
        UUID id = UUID.randomUUID();
        String code = newCode();
        UUID message = tx.execute(s -> {
            checkLimits(phone, userId);
            jdbc.update("""
                    insert into phone_verification (id, purpose, user_id, phone, form, code_hash, code_sent_at)
                    values (:id, :purpose, :user, :phone, :form, :hash, now())""", new MapSqlParameterSource()
                    .addValue("id", id).addValue("purpose", purpose.name()).addValue("user", userId)
                    .addValue("phone", phone).addValue("form", form).addValue("hash", hash(id, code)));
            return logCode(userId, phone);
        });
        deliver(id, purpose, phone, code, message);
        return new CodeSent(id, phone, VALID.toSeconds(), MAX_SENDS - 1);
    }

    /** Another code, once the last one's minute is over. The old one stops working. */
    public CodeSent resend(UUID id, Purpose purpose, UUID userId) {
        String code = newCode();
        record Next(Row row, UUID message) {}
        Next next = tx.execute(s -> {
            Row r = load(id, purpose, userId, true);
            if (r.secondsLeft() > 0) {
                throw new TooManyAttemptsException("انتظر حتى تنتهي مدة الكود الحالي ثم اطلب كودًا جديدًا");
            }
            if (r.sends() >= MAX_SENDS) {
                throw new TooManyAttemptsException("وصلت للحد الأقصى من الأكواد. تأكد من رقمك وابدأ من جديد");
            }
            checkLimits(r.phone(), userId);
            jdbc.update("""
                    update phone_verification
                       set code_hash = :hash, code_sent_at = now(), attempts = 0, sends = sends + 1
                     where id = :id""", new MapSqlParameterSource("id", id).addValue("hash", hash(id, code)));
            return new Next(r, logCode(userId, r.phone()));
        });
        deliver(id, purpose, next.row().phone(), code, next.message());
        return new CodeSent(id, next.row().phone(), VALID.toSeconds(), MAX_SENDS - next.row().sends() - 1);
    }

    /** Where a verification stands (the page was reloaded while reading the message). */
    public CodeSent state(UUID id, Purpose purpose, UUID userId) {
        Row r = load(id, purpose, userId, false);
        return new CodeSent(id, r.phone(), r.secondsLeft(), MAX_SENDS - r.sends());
    }

    /**
     * Checks the typed code; a wrong one is counted even though this throws.
     * On success the caller finishes its change and calls {@link #spend} in the
     * same transaction.
     */
    public Proven verify(UUID id, Purpose purpose, UUID userId, String code) {
        record Result(Row row, String error) {}
        Result result = tx.execute(s -> {
            Row r = load(id, purpose, userId, true);
            if (r.age() > VALID.plus(GRACE).toSeconds()) {
                return new Result(r, "انتهت مدة الكود. اطلب كودًا جديدًا");
            }
            if (r.attempts() >= MAX_WRONG) return new Result(r, tooManyWrong());
            if (MessageDigest.isEqual(hash(id, code).getBytes(StandardCharsets.US_ASCII),
                    r.hash().getBytes(StandardCharsets.US_ASCII))) {
                return new Result(r, null);
            }
            jdbc.update("update phone_verification set attempts = attempts + 1 where id = :id",
                    new MapSqlParameterSource("id", id));
            return new Result(r, r.attempts() + 1 >= MAX_WRONG ? tooManyWrong() : "الكود غير صحيح. راجع آخر رسالة وصلتك");
        });
        if (result.error() != null) {
            throw new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, "code", result.error());
        }
        Row r = result.row();
        return new Proven(r.id(), r.userId(), r.phone(), r.form());
    }

    /** Uses the verification up; a second request with the same code is refused. */
    public void spend(UUID id) {
        if (jdbc.update("delete from phone_verification where id = :id", new MapSqlParameterSource("id", id)) == 0) {
            throw new BusinessRuleException("تم استخدام هذا الكود من قبل");
        }
    }

    /** Unfinished signups hold personal details: gone after half an hour. */
    @Scheduled(fixedDelay = 5 * 60_000, initialDelay = 60_000)
    void forget() {
        jdbc.update("delete from phone_verification where created_at < now() - make_interval(mins => :life)",
                new MapSqlParameterSource("life", (int) LIFE.toMinutes()));
        jdbc.update("delete from whatsapp_message where kind = 'code' and created_at < now() - interval '2 days'", Map.of());
    }

    private void deliver(UUID id, Purpose purpose, String phone, String code, UUID message) {
        MapSqlParameterSource p = new MapSqlParameterSource("id", id).addValue("m", message);
        try {
            whatsapp.send(phone, codeText(purpose, code));
        } catch (WhatsAppException e) {
            // Nothing reached the student, so they need not wait the minute out.
            jdbc.update("update phone_verification set code_sent_at = now() - interval '1 day' where id = :id", p);
            jdbc.update("update whatsapp_message set status = 'failed', error = :e where id = :m",
                    p.addValue("e", e.reason().name().toLowerCase()));
            throw unavailable(e.reason() == Reason.NOT_ON_WHATSAPP
                    ? "هذا الرقم غير مسجّل على واتساب" : "تعذّر إرسال الكود الآن. حاول بعد قليل");
        }
        // The minute starts when the message is out, not when we began sending it.
        jdbc.update("update phone_verification set code_sent_at = now() where id = :id", p);
    }

    String codeText(Purpose purpose, String code) {
        // Whoever did not ask for it must be able to tell what it opens.
        if (purpose == Purpose.reset) {
            return "كود تغيير كلمة المرور: *" + code + "*\n\n"
                    + "صالح لمدة دقيقة واحدة. لا تشاركه مع أي شخص، وإذا لم تطلبه فتجاهل هذه الرسالة.\n" + props.siteName();
        }
        return "كود التأكيد الخاص بك: *" + code + "*\n\n"
                + "صالح لمدة دقيقة واحدة. لا تشاركه مع أي شخص.\n" + props.siteName();
    }

    /** One row per code, without the code: what the limits count. */
    private UUID logCode(UUID userId, String phone) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into whatsapp_message (id, user_id, phone, kind, status, sent_at)
                values (:id, :user, :phone, 'code', 'sent', now())""", new MapSqlParameterSource("id", id)
                .addValue("user", userId).addValue("phone", phone));
        return id;
    }

    private void checkLimits(String phone, UUID userId) {
        // One at a time per number, so a parallel burst can't pass the count together.
        jdbc.queryForList("select pg_advisory_xact_lock(hashtext(:p))", new MapSqlParameterSource("p", "code:" + phone));
        Map<String, Object> n = jdbc.queryForMap("""
                select count(*) filter (where created_at > now() - interval '1 hour') as hour, count(*) as day
                from whatsapp_message
                where kind = 'code' and status <> 'failed' and created_at > now() - interval '1 day'
                  and (phone = :phone or user_id = cast(:user as uuid))""",
                new MapSqlParameterSource("phone", phone).addValue("user", userId == null ? null : userId.toString()));
        if (((Number) n.get("day")).intValue() >= PER_DAY) {
            throw new TooManyAttemptsException("أرسلنا أكوادًا كثيرة إلى هذا الرقم اليوم. حاول غدًا");
        }
        if (((Number) n.get("hour")).intValue() >= PER_HOUR) {
            throw new TooManyAttemptsException("أرسلنا أكوادًا كثيرة إلى هذا الرقم. حاول بعد ساعة");
        }
    }

    private Row load(UUID id, Purpose purpose, UUID userId, boolean lock) {
        List<Row> rows = jdbc.query("""
                select *, extract(epoch from clock_timestamp() - code_sent_at)::float8 as age from phone_verification
                where id = :id and purpose = :purpose and created_at > now() - make_interval(mins => :life)
                  and user_id is not distinct from cast(:user as uuid)""" + (lock ? " for update" : ""),
                new MapSqlParameterSource("id", id).addValue("purpose", purpose.name())
                        .addValue("life", (int) LIFE.toMinutes())
                        .addValue("user", userId == null ? null : userId.toString()),
                (rs, i) -> new Row(id, rs.getObject("user_id", UUID.class), rs.getString("phone"), rs.getString("form"),
                        rs.getString("code_hash"), rs.getDouble("age"), rs.getInt("attempts"),
                        rs.getInt("sends")));
        if (rows.isEmpty()) throw new ResourceNotFoundException("انتهت مهلة تأكيد الرقم. ابدأ من جديد");
        return rows.get(0);
    }

    private String newCode() {
        return String.format("%06d", random.nextInt(1_000_000));
    }

    static String hash(UUID id, String code) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest((id + ":" + code).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String tooManyWrong() {
        return "محاولات خاطئة كثيرة. اطلب كودًا جديدًا بعد انتهاء المدة";
    }

    private static BusinessRuleException unavailable(String message) {
        return new BusinessRuleException(HttpStatus.SERVICE_UNAVAILABLE, message);
    }
}

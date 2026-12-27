package com.online.birthday;

import com.online.common.exception.BusinessRuleException;
import com.online.voucher.VoucherService;
import com.online.voucher.entity.Voucher;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.MonthDay;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Birthday gifts. The gift season runs 1 Aug → 31 May (Cairo time). When a
 * student's birthday falls in the season, a gift box waits for them from that
 * day on: unopened, it stays until they come back and open it (up to the end
 * of the season); once opened it stays on screen to the end of the birthday
 * (or of the day it was opened, if opened late), then goes. Inside: a
 * free-lecture code for the student's grade (an ordinary grade voucher, made
 * when the box is opened), once per season.
 *
 * The birth date is the «تاريخ الميلاد» signup-form answer: the date field
 * keyed "birth_date", else the date field whose label mentions «ميلاد».
 * Students can edit that answer, so it only counts once it has stood unchanged
 * for {@link #STABLE_DAYS} days before the birthday (its updated_at), which
 * also means the account existed that long. The code it holds opens only for
 * that student (RedeemService), so it can't be farmed and handed on.
 */
@Service
public class BirthdayGiftService {

    static final ZoneId CAIRO = ZoneId.of("Africa/Cairo");
    static final String ACTOR = VoucherService.BIRTHDAY_ACTOR;
    /** A birth date set or changed less than this many days before the birthday gets no gift that season. */
    static final int STABLE_DAYS = 30;

    public record BirthdayGift(
            /* "ready" = box still closed; "opened" = opened, shown until the day ends. */
            String state,
            LocalDate birthday,
            String first_name,
            /* "male" | "female" | null - the greeting is gendered in Arabic. */
            String gender,
            /* The age they turn, when the birth date looks real; else null. */
            Integer age,
            String grade_label,
            /* Only once opened. */
            String code,
            Boolean code_used,
            /* Stopped by staff: it opens nothing any more. */
            Boolean code_stopped,
            Instant opened_at) {}

    /** birthDateSet: the day (Cairo) the birth-date answer was last written. */
    record Student(UUID gradeId, String firstName, String gender, String gradeLabel, LocalDate joined,
                           LocalDate birthDate, LocalDate birthDateSet) {}

    private record Opened(String code, String codeStatus, Instant openedAt, LocalDate birthday) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final VoucherService vouchers;
    private final Clock clock;

    public BirthdayGiftService(NamedParameterJdbcTemplate jdbc, VoucherService vouchers) {
        this.jdbc = jdbc;
        this.vouchers = vouchers;
        this.clock = Clock.system(CAIRO);
    }

    /* ── season maths (pure) ─────────────────────────────────────────────── */

    /** The season (its starting year) a day belongs to; empty in June / July. */
    static Optional<Integer> seasonOf(LocalDate day) {
        int m = day.getMonthValue();
        if (m >= 8) return Optional.of(day.getYear());
        if (m <= 5) return Optional.of(day.getYear() - 1);
        return Optional.empty();
    }

    /** The birthday's date inside a season; empty for June / July birthdays. 29 Feb → 28 Feb off leap years. */
    static Optional<LocalDate> birthdayIn(int season, LocalDate birthDate) {
        MonthDay md = MonthDay.from(birthDate);
        int m = md.getMonthValue();
        if (m >= 8) return Optional.of(md.atYear(season));
        if (m <= 5) return Optional.of(md.atYear(season + 1));
        return Optional.empty();
    }

    /* ── API ─────────────────────────────────────────────────────────────── */

    /** The gift waiting for this student right now, if any. */
    @Transactional(readOnly = true)
    public Optional<BirthdayGift> current(UUID userId) {
        LocalDate today = LocalDate.now(clock);
        Optional<Integer> season = seasonOf(today);
        if (season.isEmpty()) return Optional.empty();
        Student s = student(userId);
        if (s == null) return Optional.empty();

        Opened opened = opened(userId, season.get());
        if (opened != null) {
            // Opened: it stays to the end of the birthday (or of the day it was
            // opened, for a box opened late), then goes.
            if (!stillShown(opened, today)) return Optional.empty();
            return Optional.of(gift("opened", opened.birthday(), s, opened));
        }
        return due(s, season.get(), today).map(day -> gift("ready", day, s, null));
    }

    /** Opens the box: makes the code (once per season) and returns the opened gift. */
    @Transactional
    public BirthdayGift open(UUID userId) {
        // Serialise per student so a double click can't mint two codes.
        jdbc.queryForList("select id from app_user where id = :u for update", new MapSqlParameterSource("u", userId));
        LocalDate today = LocalDate.now(clock);
        int season = seasonOf(today).orElseThrow(BirthdayGiftService::none);
        Student s = student(userId);
        if (s == null) throw none();

        Opened opened = opened(userId, season);
        if (opened != null) {
            if (!stillShown(opened, today)) throw none();
            return gift("opened", opened.birthday(), s, opened);
        }
        LocalDate day = due(s, season, today).orElseThrow(BirthdayGiftService::none);
        Voucher v = vouchers.issueGradeCode(s.gradeId(), ACTOR);
        jdbc.update("""
                insert into birthday_gift (user_id, season, birthday, voucher_id)
                values (:u, :s, :b, :v)
                """, new MapSqlParameterSource("u", userId).addValue("s", season)
                .addValue("b", Date.valueOf(day)).addValue("v", v.getId()));
        return gift("opened", day, s, opened(userId, season));
    }

    /* ── internals ───────────────────────────────────────────────────────── */

    /** This season's birthday if the box is due now (not yet opened). */
    static Optional<LocalDate> due(Student s, int season, LocalDate today) {
        return birthdayIn(season, s.birthDate())
                // From the birthday on; the season end bounds it (seasonOf(today) matched).
                .filter(day -> !day.isAfter(today))
                // Only birthdays they were a member for (not one before signing up).
                .filter(day -> !day.isBefore(s.joined()))
                // Only a birth date that stood unchanged for STABLE_DAYS up to the
                // birthday: moving it onto today (or onto a day just gone) earns nothing.
                .filter(day -> !s.birthDateSet().isAfter(day.minusDays(STABLE_DAYS)));
    }

    private static boolean stillShown(Opened o, LocalDate today) {
        return today.equals(o.birthday()) || today.equals(LocalDate.ofInstant(o.openedAt(), CAIRO));
    }

    private static BirthdayGift gift(String state, LocalDate day, Student s, Opened o) {
        int age = day.getYear() - s.birthDate().getYear();
        return new BirthdayGift(state, day, s.firstName(), s.gender(), age >= 5 && age <= 30 ? age : null, s.gradeLabel(),
                o == null ? null : o.code(),
                o == null ? null : "used".equals(o.codeStatus()),
                o == null ? null : "void".equals(o.codeStatus()),
                o == null ? null : o.openedAt());
    }

    private static BusinessRuleException none() {
        return new BusinessRuleException("لا توجد هدية متاحة حاليًا");
    }

    /** An active student with a grade and a readable birth date; else null. */
    private Student student(UUID userId) {
        List<Student> rows = jdbc.query("""
                select u.first_name, u.gender, u.grade_id, g.label_ar,
                       (u.created_at at time zone 'Africa/Cairo')::date as joined,
                       b.value as birth_date,
                       (b.updated_at at time zone 'Africa/Cairo')::date as birth_date_set
                from app_user u
                join grade g on g.id = u.grade_id
                join lateral (
                    select v.value, v.updated_at
                    from user_field_value v
                    join signup_field f on f.id = v.field_id
                    where v.user_id = u.id and f.type = 'date'
                      and (f.field_key = 'birth_date' or f.label like '%ميلاد%')
                    order by (f.field_key = 'birth_date') desc, f.sort_order
                    limit 1
                ) b on true
                where u.id = :u and u.status = 'active'
                """, new MapSqlParameterSource("u", userId), (rs, i) -> {
            LocalDate birth;
            try {
                birth = LocalDate.parse(rs.getString("birth_date").trim());
            } catch (DateTimeParseException e) {
                return null;
            }
            return new Student(rs.getObject("grade_id", UUID.class), rs.getString("first_name"),
                    rs.getString("gender"), rs.getString("label_ar"), rs.getDate("joined").toLocalDate(), birth,
                    rs.getDate("birth_date_set").toLocalDate());
        });
        return rows.isEmpty() ? null : rows.get(0);
    }

    private Opened opened(UUID userId, int season) {
        List<Opened> rows = jdbc.query("""
                select v.code, v.status, bg.opened_at, bg.birthday
                from birthday_gift bg
                join voucher v on v.id = bg.voucher_id
                where bg.user_id = :u and bg.season = :s
                """, new MapSqlParameterSource("u", userId).addValue("s", season), (rs, i) -> {
            Timestamp at = rs.getTimestamp("opened_at");
            return new Opened(rs.getString("code"), rs.getString("status"), at.toInstant(),
                    rs.getDate("birthday").toLocalDate());
        });
        return rows.isEmpty() ? null : rows.get(0);
    }
}

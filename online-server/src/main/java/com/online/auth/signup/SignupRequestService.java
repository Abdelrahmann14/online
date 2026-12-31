package com.online.auth.signup;

import com.online.auth.security.PermissionService;
import com.online.auth.signup.SignupDtos.RequestState;
import com.online.auth.signup.SignupRequestDtos.RequestRow;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.signupform.SignupFieldDtos.Answer;
import com.online.signupform.SignupFormService;
import com.online.user.repository.UserSearchRepositoryImpl;
import com.online.whatsapp.WhatsAppOutbox;
import com.online.whatsapp.WhatsAppProperties;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * New accounts waiting for staff. The account exists from the moment the
 * student finishes the form, with status "pending", which no sign-in accepts;
 * approving it makes it an ordinary active account. Either answer is told to
 * the student on WhatsApp.
 *
 * <p>Rejecting is never final (owner, 2026-12-28): it sends the request back
 * with what must be corrected. The student reads it there or when signing in, opens the
 * same form filled in, and sends it again for another look.
 */
@Service
public class SignupRequestService {

    private static final String WAITING = "r.decision is null and u.status = 'pending'";

    private final NamedParameterJdbcTemplate jdbc;
    private final SignupFormService form;
    private final PermissionService permissionCache;
    private final WhatsAppOutbox outbox;
    private final WhatsAppProperties props;

    public SignupRequestService(NamedParameterJdbcTemplate jdbc, SignupFormService form,
                                PermissionService permissionCache, WhatsAppOutbox outbox, WhatsAppProperties props) {
        this.jdbc = jdbc;
        this.form = form;
        this.permissionCache = permissionCache;
        this.outbox = outbox;
        this.props = props;
    }

    /** Called with the account's own insert, in its transaction. {@code asked}: what
     *  staff asked to correct last time, so they see it beside the new one; null = a first request. */
    void open(UUID userId, String asked) {
        jdbc.update("insert into signup_request (user_id, reason) values (:u, :asked)",
                new MapSqlParameterSource("u", userId).addValue("asked", asked));
    }

    /**
     * Called before a new account's insert, in its transaction. One statement
     * that looks at the status itself: whoever holds the email by now (another
     * signup sent at the same moment, a request approved meanwhile) must stay.
     * Returns what staff had asked to correct, or null.
     */
    String dropRejected(String email) {
        List<String> asked = jdbc.queryForList("""
                delete from app_user u where lower(u.email) = lower(:e) and u.status = 'rejected'
                returning (select r.reason from signup_request r where r.user_id = u.id)""",
                new MapSqlParameterSource("e", email), String.class);
        return asked.isEmpty() ? null : asked.get(0);
    }

    @Transactional(readOnly = true)
    public long waiting() {
        Long n = jdbc.queryForObject("select count(*) from signup_request r join app_user u on u.id = r.user_id where "
                + WAITING, Map.of(), Long.class);
        return n == null ? 0 : n;
    }

    /** @param status pending (longest waiting first) | approved | rejected (latest first) */
    @Transactional(readOnly = true)
    public Page<RequestRow> list(String status, String q, Pageable page) {
        boolean pending = !"approved".equals(status) && !"rejected".equals(status);
        MapSqlParameterSource p = new MapSqlParameterSource("limit", page.getPageSize())
                .addValue("offset", page.getOffset());
        String where = " where " + (pending ? WAITING : "r.decision = :status");
        if (!pending) p.addValue("status", status);
        String typed = SignupDtos.clean(q);
        if (typed != null) {
            where += " and " + """
                    (u.first_name || ' ' || u.second_name ilike :q or u.email ilike :q or u.phone like :digits
                     or exists (select 1 from user_field_value v where v.user_id = u.id and v.value ilike :q))""";
            p.addValue("q", UserSearchRepositoryImpl.contains(typed))
                    .addValue("digits", UserSearchRepositoryImpl.contains(UserSearchRepositoryImpl.phoneTerm(typed)));
        }
        String from = " from signup_request r join app_user u on u.id = r.user_id";
        Long total = jdbc.queryForObject("select count(*)" + from + where, p, Long.class);
        List<RequestRow> rows = jdbc.query("""
                select u.id, trim(u.first_name || ' ' || u.second_name) as name, u.email, u.phone, u.gender,
                       u.phone_verified_at is not null as verified, g.label_ar, r.created_at, r.decided_at, r.reason,
                       trim(d.first_name || ' ' || d.second_name) as decided_by, m.status as m_status, m.error as m_error"""
                + from + "\n" + """
                left join grade g on g.id = u.grade_id
                left join app_user d on d.id = r.decided_by
                left join lateral (select status, error from whatsapp_message
                                    where user_id = u.id and kind = case r.decision when 'rejected' then 'returned' else 'approved' end order by created_at desc limit 1) m on true"""
                + where + " order by " + (pending ? "r.created_at, u.id" : "r.decided_at desc, u.id")
                + " limit :limit offset :offset", p,
                (rs, i) -> new RequestRow(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("email"),
                        rs.getString("phone"), rs.getBoolean("verified"), rs.getString("gender"),
                        rs.getString("label_ar"), List.of(), rs.getTimestamp("created_at").toInstant(),
                        instant(rs.getTimestamp("decided_at")), rs.getString("decided_by"), rs.getString("reason"),
                        rs.getString("m_status"), rs.getString("m_error")));
        Map<UUID, List<Answer>> answers = form.answersOf(rows.stream().map(RequestRow::id).toList());
        return new PageImpl<>(rows.stream().map(r -> new RequestRow(r.id(), r.name(), r.email(), r.phone(),
                r.phone_verified(), r.gender(), r.grade_label(), answers.getOrDefault(r.id(), List.of()), r.created_at(),
                r.decided_at(), r.decided_by(), r.reason(), r.message_status(), r.message_error())).toList(),
                page, total == null ? 0 : total);
    }

    /**
     * Requests someone else decided on meanwhile are skipped. Returns how many
     * were approved now. A rejected request may be approved after all, but only
     * from the rejected ones ({@code from}): a list of waiting requests drawn
     * before a colleague refused one must not open that account.
     *
     * @param tell a WhatsApp number is linked. Without one no message is made at
     *             all (owner, 2026-12-28): kept ones would all go out on the day
     *             a number is linked, to students who signed in long ago
     */
    @Transactional
    public int approve(List<UUID> ids, String from, UUID staff, boolean tell) {
        List<Map<String, Object>> done = jdbc.queryForList("""
                update app_user set status = 'active', updated_at = now(), version = version + 1
                 where id in (:ids) and status in (:from)
                   and exists (select 1 from signup_request r where r.user_id = app_user.id)
                returning id, first_name, email, phone""", new MapSqlParameterSource("ids", ids)
                .addValue("from", from == null ? List.of("pending", "rejected") : List.of(from)));
        for (Map<String, Object> u : done) {
            UUID id = (UUID) u.get("id");
            decide(id, "approved", null, staff);
            permissionCache.evict(id);
            if (tell && u.get("phone") != null) {
                outbox.add(id, (String) u.get("phone"), "approved",
                        approvedText((String) u.get("first_name"), (String) u.get("email")));
            }
        }
        return done.size();
    }

    /**
     * The linked number may be away for a while (its phone, the internet, a rest
     * WhatsApp asked for); after a day the news is old and is not sent any more.
     * Runs at the start too, before the first waiting message is sent.
     */
    @Scheduled(fixedDelay = 60 * 60_000)
    void dropOldNews() {
        jdbc.update("""
                update whatsapp_message set status = 'failed', error = 'not_connected'
                 where status = 'queued' and kind in ('approved', 'returned') and created_at < now() - interval '1 day'""", Map.of());
    }

    /** {@code tell}: as in {@link #approve}. */
    @Transactional
    public void reject(UUID id, String reason, UUID staff, boolean tell) {
        List<Map<String, Object>> done = jdbc.queryForList("""
                update app_user set status = 'rejected', updated_at = now(), version = version + 1
                 where id = :id and status = 'pending'
                returning first_name, email, phone""", new MapSqlParameterSource("id", id));
        if (done.isEmpty()) throw new BusinessRuleException("تمت مراجعة هذا الطلب من قبل. حدّث الصفحة");
        String asked = SignupDtos.clean(reason);
        decide(id, "rejected", asked, staff);
        Map<String, Object> u = done.get(0);
        if (tell && u.get("phone") != null) {
            outbox.add(id, (String) u.get("phone"), "returned",
                    returnedText((String) u.get("first_name"), (String) u.get("email"), asked));
        }
    }

    /**
     * Why the account can't sign in, in words for its owner. The name it goes
     * under tells the sign-in page what to show: "waiting", or "returned" = offer
     * the form again.
     */
    @Transactional(readOnly = true)
    public FieldValidationException closed(UUID userId, String status) {
        if ("pending".equals(status)) {
            return new FieldValidationException(HttpStatus.FORBIDDEN, "waiting",
                    "بياناتك صحيحة، لكن لم تتم الموافقة على طلبك بعد. يمكنك الدخول بعد موافقة فريق المنصة عليه");
        }
        String reason = reason(userId);
        return new FieldValidationException(HttpStatus.FORBIDDEN, "returned", "لا يمكنك الدخول قبل تعديل طلبك"
                + (reason == null ? "" : ". المطلوب: " + reason.replaceAll("[.\\s]+$", "")) + ". صحّح بياناتك وأرسل الطلب من جديد");
    }

    /**
     * Where a request stands, for the browser that sent it: pending | returned |
     * approved, or gone (deleted, or replaced by the corrected one), and what
     * to correct. Nothing else is said: whoever asks only has the request's random id.
     */
    @Transactional(readOnly = true)
    public RequestState state(UUID id) {
        return jdbc.query("""
                select case u.status when 'pending' then 'pending' when 'rejected' then 'returned' else 'approved' end as state,
                       case u.status when 'rejected' then r.reason end as reason
                  from signup_request r join app_user u on u.id = r.user_id where u.id = :id""",
                new MapSqlParameterSource("id", id),
                (rs, i) -> new RequestState(rs.getString("state"), rs.getString("reason")))
                .stream().findFirst().orElse(new RequestState("gone", null));
    }

    /**
     * Whether this student already has a request waiting, under another email. The
     * number alone does not say so: brothers and sisters share one. So the name
     * counts too, however it is spelled (أ/ا, ة/ه, ى/ي) and with or without its last part.
     */
    boolean alreadyWaiting(String name, String phone) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists (
                  select 1 from app_user u, lateral (
                    select translate(u.first_name || ' ' || u.second_name, 'أإآةى', 'اااهي') as has,
                           translate(:name, 'أإآةى', 'اااهي') as asks) n
                   where u.status = 'pending' and u.phone = :phone
                     and (n.has = n.asks or n.has like n.asks || ' %' or n.asks like n.has || ' %'))""",
                new MapSqlParameterSource("name", name).addValue("phone", phone), Boolean.class));
    }

    /** What staff asked to correct, or null. */
    String reason(UUID userId) {
        return jdbc.queryForList("select reason from signup_request where user_id = :u and reason is not null",
                new MapSqlParameterSource("u", userId), String.class).stream().findFirst().orElse(null);
    }

    String approvedText(String firstName, String email) {
        return "مرحبًا " + firstName + "، تمت الموافقة على طلبك في " + props.siteName() + ".\n\n"
                + "يمكنك الآن تسجيل الدخول بالبريد " + email + " وكلمة المرور التي اخترتها."
                + (props.siteUrl().isBlank() ? "" : "\n" + props.siteUrl());
    }

    String returnedText(String firstName, String email, String asked) {
        return "مرحبًا " + firstName + "، راجع فريق " + props.siteName() + " طلبك، ويحتاج إلى تعديل قبل الموافقة عليه.\n\n"
                + "المطلوب: " + asked + "\n\n"
                + "سجّل الدخول بالبريد " + email + " وكلمة المرور التي اخترتها، ثم عدّل بياناتك وأرسل الطلب من جديد."
                + (props.siteUrl().isBlank() ? "" : "\n" + props.siteUrl());
    }

    private void decide(UUID id, String decision, String reason, UUID staff) {
        jdbc.update("""
                update signup_request set decision = :d, reason = :reason, decided_by = :by, decided_at = now()
                 where user_id = :id""", new MapSqlParameterSource("id", id).addValue("d", decision)
                .addValue("reason", reason).addValue("by", staff));
    }

    private static java.time.Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}

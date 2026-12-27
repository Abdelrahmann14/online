package com.online.auth.signup;

import com.online.common.exception.BusinessRuleException;
import com.online.whatsapp.WhatsAppClient;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.Map;

/** The two switches on new accounts (V40), read on every use so a change counts at once. */
@Component
public class SignupSettings {

    /**
     * @param verify_whatsapp numbers must be on WhatsApp and the student's own
     *                        is confirmed with a code (also when they change it)
     * @param review_requests a new account waits for staff's approval
     */
    public record Rules(boolean verify_whatsapp, boolean review_requests) {}

    /** null = leave that switch as it is: two people may each be turning one. */
    public record Change(Boolean verify_whatsapp, Boolean review_requests) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final WhatsAppClient whatsapp;

    public SignupSettings(NamedParameterJdbcTemplate jdbc, WhatsAppClient whatsapp) {
        this.jdbc = jdbc;
        this.whatsapp = whatsapp;
    }

    public Rules get() {
        return jdbc.queryForObject("select verify_whatsapp, review_requests from signup_settings", Map.of(),
                (rs, i) -> new Rules(rs.getBoolean(1), rs.getBoolean(2)));
    }

    public Rules set(Change next) {
        if (Boolean.TRUE.equals(next.verify_whatsapp()) && !get().verify_whatsapp() && !whatsapp.status().checking()) {
            throw new BusinessRuleException("اربط رقم واتساب المنصة أولًا، ثم فعّل تأكيد الأرقام");
        }
        jdbc.update("""
                update signup_settings set verify_whatsapp = coalesce(cast(:v as boolean), verify_whatsapp),
                       review_requests = coalesce(cast(:r as boolean), review_requests),
                       updated_at = now(), updated_by = :by""",
                new MapSqlParameterSource("v", next.verify_whatsapp()).addValue("r", next.review_requests())
                        .addValue("by", SecurityContextHolder.getContext().getAuthentication().getName()));
        return get();
    }
}

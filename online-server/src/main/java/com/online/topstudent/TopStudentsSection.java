package com.online.topstudent;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/** The switch over the whole part of the landing page, read on every use so a change counts at once. */
@Component
public class TopStudentsSection {

    private final JdbcTemplate jdbc;

    public TopStudentsSection(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public boolean visible() {
        return Boolean.TRUE.equals(jdbc.queryForObject("select visible from top_students_section", Boolean.class));
    }

    public void show(boolean visible) {
        jdbc.update("update top_students_section set visible = ?, updated_at = now(), updated_by = ?",
                visible, SecurityContextHolder.getContext().getAuthentication().getName());
    }
}

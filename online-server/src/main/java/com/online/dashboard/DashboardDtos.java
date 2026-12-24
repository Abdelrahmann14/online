package com.online.dashboard;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class DashboardDtos {
    private DashboardDtos() {}

    /** Platform inventory and people, all time (not range-scoped). */
    public record Totals(
            long students,
            long students_new,
            long students_active,
            long staff,
            long grades,
            long courses_online,
            long courses_center,
            long courses_hidden,
            long lectures_active,
            long lectures_hidden,
            long videos,
            long video_seconds,
            long exams,
            long questions,
            long materials,
            long offers_active,
            long vouchers_total,
            long vouchers_used,
            long vouchers_unused,
            long enrollments_active
    ) {}

    /** One labelled slice/bar for a chart. */
    public record NamedCount(String key, String label, long value) {}

    /**
     * A headline number for the chosen range: its total, the total of the
     * range just before it (for the change), and one value per day (oldest first).
     */
    public record Kpi(String key, double value, double previous, List<Double> series) {}

    /** Something to fix or follow up, with up to a few examples to jump to. */
    public record Ref(String id, String course_id, String lecture_id, String name, String detail) {}

    public record Attention(String key, long count, List<Ref> items) {}

    public record LectureStat(String id, String course_id, String name, String course_name, long opened, double value) {}

    public record VideoStat(String id, String lecture_id, String course_id, String title, String lecture_name,
                            long views, long viewers, long completions) {}

    public record ExamStat(String id, String lecture_id, String course_id, String name, String lecture_name,
                           long attempts, Double avg_score, Double pass_rate) {}

    public record ExamSummary(long attempts, Double avg_score, Double pass_rate, List<ExamStat> hardest) {}

    public record GradeCodes(String grade, long unused, long used) {}

    public record StudentStat(String id, String name, String grade, long views, long completions, long attempts, Double avg_score) {}

    /** type: signup | enroll | exam | question. */
    public record Event(String type, Instant at, String who, String what, String detail) {}

    public record Birthday(String name, String grade, Integer age) {}

    public record UpcomingResult(String exam, String lecture_name, Instant at) {}

    public record Dashboard(
            int days,
            LocalDate from,
            LocalDate to,
            Totals totals,
            List<Kpi> kpis,
            List<Attention> attention,
            List<NamedCount> students_by_grade,
            List<NamedCount> gender,
            List<LectureStat> top_lectures,
            List<VideoStat> top_videos,
            ExamSummary exams,
            List<GradeCodes> codes_by_grade,
            List<NamedCount> vouchers_by_status,
            List<NamedCount> enrollments_by_source,
            List<StudentStat> top_students,
            List<Event> recent,
            List<Birthday> birthdays,
            List<UpcomingResult> upcoming_results
    ) {}
}

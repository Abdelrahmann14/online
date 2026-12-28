package com.online.catalog.browse;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class CatalogDtos {
    private CatalogDtos() {}

    /*
     * Prices here are what a student pays: 0 for every lecture of a center
     * course, whatever its price field says (they are free by the owner's rule).
     */

    /** Course card: counts, total video time and total price over ACTIVE lectures. */
    public record CatalogCourse(
            UUID id, String name, String grade_label, long lecture_count,
            String description, Long image_version, long total_seconds, BigDecimal total_price,
            /* "online" | "center": the student's two course sections. */
            String type,
            /* how many of lecture_count are open to the student */
            long owned_count) {}

    public record CatalogLecture(
            UUID id, String name, String description, BigDecimal price,
            /* published items: all, then by type (a draft is not counted, students can't see it) */
            long item_count, long video_count, long exam_count,
            long total_seconds, boolean enrolled) {}

    public record CatalogCourseDetail(
            UUID id, String name, String grade_label, String description, Long image_version,
            long total_seconds, BigDecimal total_price, List<CatalogLecture> lectures,
            /* "online" | "center" */
            String type) {}

    /**
     * One lecture item as the student sees it, with their own progress:
     * videos carry length + views used/allowed; exams carry minutes +
     * attempts used/allowed. {@code completed} = video finished, or exam passed.
     * Limits are null when unlimited; fields of the other type are null.
     */
    public record CatalogItem(
            UUID id, String type, String title,
            Integer duration_seconds, Integer max_views, Long views_used,
            Integer duration_minutes, Integer max_attempts, Long attempts_used,
            boolean completed,
            /* waits behind an exam the student hasn't taken (see ItemSequence) */
            boolean blocked) {}

    public record CatalogMaterial(UUID id, String title, String file_type) {}

    /** Sent only to a student the lecture is open to. */
    public record CatalogLectureContent(
            UUID id, String name,
            List<CatalogItem> items, List<CatalogMaterial> materials,
            UUID course_id, String course_name) {}

    /** A lecture that is not open to this student, and what opens it. Nothing of what is inside. */
    public record LectureDoor(
            UUID id, String name, UUID course_id, String course_name,
            /* opens without a code */
            boolean free,
            /* on the student's course page now: can be opened or bought */
            boolean available,
            /* the student had it: "offer" = it left their offer, "staff" = taken back; else null */
            String closed_by) {}

    /** A lecture the student owns (active enrollment), for "محاضراتي". */
    public record MyLecture(
            UUID id, String name, UUID course_id, String course_name, String grade_label,
            long video_count, long exam_count, String source, Instant enrolled_at,
            /* "online" | "center" */
            String course_type) {}

    /**
     * One «جديد» notice in the student's header bell.
     * kind: lecture | course | offer | item (content added to a lecture later).
     */
    public record Notice(
            String kind,
            /* the lecture / course / offer / item itself */
            UUID id,
            String title,
            /* kind=item: video | exam | file */
            String item_type,
            UUID lecture_id, String lecture_name,
            UUID course_id, String course_name,
            /* "online" | "center" */
            String course_type,
            /* lecture: its price; offer: what the student pays; else null */
            BigDecimal price,
            /* when it reached students */
            Instant at,
            boolean enrolled, boolean read) {}

    public record NewLectures(long unread, List<Notice> items) {}

    /** One lecture inside an offer, and whether the student already has it. */
    public record CatalogOfferLecture(UUID id, String name, BigDecimal price, UUID course_id, String course_name, boolean owned) {}

    /**
     * An offer of the student's grade: its price, the discount (EGP off the
     * price, null when none), what the student pays (final_price), what its
     * lectures cost one by one (lectures_value), and how many they already own.
     */
    public record CatalogOffer(
            UUID id, String name, String brief, String grade_label, Long image_version,
            BigDecimal price, BigDecimal discount, BigDecimal final_price,
            BigDecimal lectures_value,
            long lecture_count, long owned_count, List<CatalogOfferLecture> lectures) {}

    /* ── Public (unauthenticated) landing data: what a course is, never its price or content ── */

    public record PublicCourse(String name, long lecture_count) {}

    /** One of a grade's newest lectures, as a card under its course's cover. */
    public record PublicLatestLecture(
            UUID id, String name, String description,
            UUID course_id, String course_name, Long image_version,
            long video_count, long exam_count, long total_seconds) {}

    public record PublicGrade(String label, String stage, List<PublicCourse> courses, List<PublicLatestLecture> latest) {}

    public record PublicOverview(List<PublicGrade> grades) {}
}

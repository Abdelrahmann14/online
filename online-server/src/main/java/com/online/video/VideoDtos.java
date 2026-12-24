package com.online.video;

public final class VideoDtos {
    private VideoDtos() {}

    /** watermark: who is watching (name + phone), drawn over the player so a
     *  screen recording that leaks always carries the student's identity. */
    public record PlayGrant(String provider, String video_id, long views_used, Integer max_views, String watermark) {}

    public record StudentStats(long completed_videos, long completed_exams, Double average_score, long enrolled_lectures) {}
}

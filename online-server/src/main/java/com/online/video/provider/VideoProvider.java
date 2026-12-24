package com.online.video.provider;

import com.online.catalog.item.Video;

/**
 * Resolves how the client should play a video. YouTube returns the videoId for
 * the IFrame embed; Bunny/Vimeo with real signed URLs implement the same
 * interface later with no call-site change.
 */
public interface VideoProvider {

    record Playback(String provider, String embedRef) {}

    String key(); // "youtube"

    Playback resolvePlayback(Video video);
}

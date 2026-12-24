package com.online.video.provider;

import com.online.catalog.item.Video;
import org.springframework.stereotype.Component;

/** Unlisted YouTube: the embed ref is the stored videoId. Honest limitation:
 *  this gates access to the embed and counts authenticated opens; it is not DRM
 *  (an unlisted link is shareable). Bunny Stream signed URLs are the upgrade. */
@Component
public class YoutubeVideoProvider implements VideoProvider {

    @Override
    public String key() {
        return "youtube";
    }

    @Override
    public Playback resolvePlayback(Video video) {
        return new Playback("youtube", video.getExternalRef());
    }
}

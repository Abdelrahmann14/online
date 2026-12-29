package com.online.center;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The Google Maps link in what staff pasted. The Maps app shares the place's
 * name together with its link, so the link is looked for inside the text. Every
 * visitor is sent there, so nothing but Google Maps itself is accepted.
 */
final class MapLink {

    static final int MAX = 2000;

    private static final Pattern ADDRESS = Pattern.compile("(?:https?://)?(?:[a-z0-9-]+\\.)+[a-z]{2,}/\\S*", Pattern.CASE_INSENSITIVE);
    private static final Pattern GOOGLE = Pattern.compile("(www\\.|maps\\.)?google\\.(com|[a-z]{2}|(com|co)\\.[a-z]{2})");

    private MapLink() {}

    static Optional<String> in(String text) {
        if (text == null) return Optional.empty();
        Matcher m = ADDRESS.matcher(text);
        while (m.find()) {
            String link = "https://" + m.group().replaceFirst("(?i)^https?://", "");
            if (link.length() <= MAX && isMaps(link)) return Optional.of(link);
        }
        return Optional.empty();
    }

    private static boolean isMaps(String link) {
        try {
            URI uri = new URI(link);
            if (uri.getHost() == null || uri.getUserInfo() != null || uri.getPort() != -1) return false;
            String host = uri.getHost().toLowerCase();
            String path = uri.getPath();
            if (host.equals("maps.app.goo.gl")) return path.length() > 1;
            if (host.equals("goo.gl")) return path.startsWith("/maps/");
            if (!GOOGLE.matcher(host).matches()) return false;
            return host.startsWith("maps.") || path.equals("/maps") || path.startsWith("/maps/");
        } catch (URISyntaxException e) {
            return false;
        }
    }
}

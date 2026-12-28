// YouTube link helpers. Videos are stored by their 11-char videoId only;
// admins paste whatever link YouTube gave them and we pull the id out.

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set([
  "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "studio.youtube.com",
  "youtube-nocookie.com", "www.youtube-nocookie.com",
]);
const SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
/** What comes before the id in the path: /shorts/ID, /video/ID/edit (Studio, where the teacher uploads)... */
const BEFORE_ID = new Set(["shorts", "embed", "live", "video", "v", "e"]);
/** Direction marks and zero-width characters: they come along when a link is copied out of an Arabic chat. */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/** videoId from a YouTube link of any shape, from text or embed code holding
 *  one, or a bare id. Null when there is no recognisable YouTube video. */
export function youtubeId(input: string): string | null {
  const raw = input.replace(INVISIBLE, "").trim();
  if (VIDEO_ID.test(raw)) return raw;

  // A phone shares "title https://youtu.be/..."; the embed code holds the link in quotes.
  const link = /(?:https?:)?\/\/[^\s"'<>]+/i.exec(raw)?.[0] ?? raw;
  let url: URL;
  try {
    url = new URL(/^https?:/i.test(link) ? link : `https://${link.replace(/^\/\//, "")}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  let id: string | null | undefined;
  if (SHORT_HOSTS.has(host)) id = parts[0];
  else if (!HOSTS.has(host)) return null;
  else if (parts[0] === "watch") id = url.searchParams.get("v");
  else if (BEFORE_ID.has(parts[0])) id = parts[1];

  return id && VIDEO_ID.test(id) ? id : null;
}

export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function youtubeThumb(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

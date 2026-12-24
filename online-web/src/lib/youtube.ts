// YouTube link helpers. Videos are stored by their 11-char videoId only;
// admins paste whatever link YouTube gave them and we pull the id out.

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);

/** videoId from a YouTube link (watch, youtu.be, shorts, embed, live) or a
 *  bare id. Null when the input is not a recognisable YouTube video. */
export function youtubeId(input: string): string | null {
  const raw = input.trim();
  if (VIDEO_ID.test(raw)) return raw;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  let id: string | null | undefined;
  if (SHORT_HOSTS.has(host)) id = parts[0];
  else if (!HOSTS.has(host)) return null;
  else if (parts[0] === "watch") id = url.searchParams.get("v");
  else if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") id = parts[1];

  return id && VIDEO_ID.test(id) ? id : null;
}

export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function youtubeThumb(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

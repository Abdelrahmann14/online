// What kind of file a lecture material is, from its mime type and (as a
// fallback) the extension at the end of its title. Drives the type icon and
// how FilePreview renders it.

export type FileKind = "pdf" | "image" | "video" | "audio" | "text" | "doc" | "sheet" | "slides" | "archive" | "other";

const EXT: Record<string, FileKind> = {
  pdf: "pdf",
  jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image", bmp: "image", svg: "image", avif: "image",
  mp4: "video", webm: "video", ogv: "video", mov: "video", m4v: "video",
  mp3: "audio", wav: "audio", ogg: "audio", oga: "audio", m4a: "audio", aac: "audio", flac: "audio", opus: "audio",
  txt: "text", csv: "text", json: "text", md: "text", markdown: "text", log: "text", xml: "text",
  doc: "doc", docx: "doc", odt: "doc", rtf: "doc",
  xls: "sheet", xlsx: "sheet", ods: "sheet",
  ppt: "slides", pptx: "slides", odp: "slides",
  zip: "archive", rar: "archive", "7z": "archive", tar: "archive", gz: "archive",
};

/** Lower-case extension at the end of a name ("درس 1.PDF" → "pdf"), or "". */
export function extensionOf(name: string | null | undefined): string {
  const m = /\.([a-z0-9]{1,8})$/i.exec((name ?? "").trim());
  return m ? m[1].toLowerCase() : "";
}

export function fileKind(mime: string | null | undefined, name?: string | null): FileKind {
  const t = (mime ?? "").toLowerCase().split(";")[0].trim();
  if (t === "application/pdf") return "pdf";
  // Browsers can't draw these, so they are "other" rather than a broken <img>.
  if (t.startsWith("image/") && !/heic|heif|tiff/.test(t)) return "image";
  if (t.startsWith("video/")) return "video";
  if (t.startsWith("audio/")) return "audio";
  if (t.startsWith("text/") || t === "application/json" || t === "application/xml") return "text";
  if (/wordprocessingml|msword|opendocument\.text|rtf/.test(t)) return "doc";
  if (/spreadsheetml|ms-excel|opendocument\.spreadsheet/.test(t)) return "sheet";
  if (/presentationml|ms-powerpoint|opendocument\.presentation/.test(t)) return "slides";
  if (/zip|rar|7z|x-tar|gzip/.test(t)) return "archive";
  return EXT[extensionOf(name)] ?? "other";
}

/** Can FilePreview show this kind in the browser? */
export const previewable = (k: FileKind) => k === "pdf" || k === "image" || k === "video" || k === "audio" || k === "text";

/** The mime a blob should carry so the browser renders it (servers may send octet-stream). */
export function mimeFor(kind: FileKind, mime: string | null | undefined, name?: string | null): string | null {
  const t = (mime ?? "").toLowerCase().split(";")[0].trim();
  if (t && t !== "application/octet-stream") return t;
  const ext = extensionOf(name);
  if (kind === "pdf") return "application/pdf";
  if (kind === "image") return ext === "svg" ? "image/svg+xml" : `image/${ext === "jpg" ? "jpeg" : ext || "jpeg"}`;
  if (kind === "video") return ext === "webm" ? "video/webm" : ext === "mov" ? "video/quicktime" : "video/mp4";
  if (kind === "audio") return ext === "wav" ? "audio/wav" : ext === "ogg" || ext === "oga" || ext === "opus" ? "audio/ogg" : "audio/mpeg";
  if (kind === "text") return "text/plain";
  return null;
}

export const KIND_LABEL: Record<FileKind, string> = {
  pdf: "PDF",
  image: "صورة",
  video: "فيديو",
  audio: "ملف صوتي",
  text: "ملف نصي",
  doc: "مستند Word",
  sheet: "جدول Excel",
  slides: "عرض PowerPoint",
  archive: "ملف مضغوط",
  other: "ملف",
};

/** 1536 → "1.5 KB", 5_300_000 → "5.1 MB". */
export function formatBytes(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n) || n < 0) return null;
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`;
}

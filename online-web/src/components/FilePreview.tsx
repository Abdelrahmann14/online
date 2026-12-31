// Drive-like viewer for lecture materials: a full-screen dark overlay with a
// top bar (type icon + title, "2 من 5", download, close), the file itself in
// the middle (PDF / image / video / audio / text) and prev/next between the
// lecture's files. Bytes come through the authenticated API as a blob; every
// object URL made here is revoked when the viewer closes.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileArchive,
  FileAudio,
  FileBlank,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileType,
  FileVideo,
  Loader2,
  Presentation,
  RefreshCw,
  X,
} from "@/components/icons";
import { API_BASE_URL, ApiError, errorMessage } from "@/lib/api";
import { getToken } from "@/lib/session";
import { downloadFile, filenameOf, saveBlob } from "@/lib/download";
import { KIND_LABEL, fileKind, formatBytes, mimeFor, previewable, type FileKind } from "@/lib/fileKind";

export type PreviewFile = {
  id: string;
  title: string;
  /** Mime type as stored with the material. */
  file_type: string | null;
  size_bytes?: number | null;
};

const ICONS: Record<FileKind, typeof FileBlank> = {
  pdf: FileText,
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  text: FileCode,
  doc: FileType,
  sheet: FileSpreadsheet,
  slides: Presentation,
  archive: FileArchive,
  other: FileBlank,
};

/** Icon for a material's file type (pdf / image / video / audio / doc / other...). */
export function MaterialTypeIcon({ mime, name, className = "size-[18px]" }: { mime: string | null | undefined; name?: string | null; className?: string }) {
  const Icon = ICONS[fileKind(mime, name)];
  return <Icon className={className} aria-hidden />;
}

/**
 * Open when `index` points at a file in `files`. Prev/next call
 * `onIndexChange`; Esc, the X button and the browser's own back do not
 * navigate anywhere else.
 */
export function FilePreview({
  files,
  index,
  onIndexChange,
  onClose,
}: {
  files: PreviewFile[];
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  if (index == null || !files[index]) return null;
  return <Viewer files={files} index={index} onIndexChange={onIndexChange} onClose={onClose} />;
}

/* ─────────────────────────────── loading ─────────────────────────────── */

type Loaded = {
  blob: Blob;
  /** Object URL for media kinds (null for text). */
  url: string | null;
  text?: string;
  truncated?: boolean;
  filename: string;
};

type State =
  | { status: "loading"; progress: number | null }
  | { status: "ready"; data: Loaded }
  | { status: "error"; message: string }
  | { status: "unsupported" };

const TEXT_LIMIT = 1024 * 1024;

async function fetchMaterial(
  file: PreviewFile,
  kind: FileKind,
  signal: AbortSignal,
  onProgress: (p: number) => void,
): Promise<Loaded> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/materials/${file.id}/download?inline=true`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "تعذّر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى");
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      res.status === 401 || res.status === 403
        ? "لا يمكنك فتح هذا الملف حالياً"
        : res.status === 404
          ? "الملف غير موجود، ربما تم حذفه"
          : "تعذّر تحميل الملف. حاول مرة أخرى",
    );
  }

  // Stream with progress when the size is known (big PDFs / videos).
  const total = Number(res.headers.get("content-length")) || file.size_bytes || 0;
  let blob: Blob;
  if (res.body && total > 0) {
    const reader = res.body.getReader();
    const chunks: BlobPart[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onProgress(Math.min(1, received / total));
    }
    blob = new Blob(chunks, { type: res.headers.get("content-type") ?? "" });
  } else {
    blob = await res.blob();
  }

  const filename = filenameOf(res, file.title);
  if (kind === "text") {
    const truncated = blob.size > TEXT_LIMIT;
    const text = await readText(blob.slice(0, TEXT_LIMIT));
    return { blob, url: null, text, truncated, filename };
  }
  // Servers may label files application/octet-stream; the viewer needs the real type.
  const known = [blob.type, file.file_type].find((t) => t && !/octet-stream/i.test(t));
  const type = mimeFor(kind, known, filename || file.title) ?? blob.type;
  const typed = type && type !== blob.type ? new Blob([blob], { type }) : blob;
  return { blob: typed, url: URL.createObjectURL(typed), filename };
}

/** Text files here often come from an Arabic Windows: not UTF-8 means Windows-1256. */
async function readText(part: Blob): Promise<string> {
  const bytes = new Uint8Array(await part.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    // stream: a letter cut in half at the end of the part is not an error.
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: true });
  } catch {
    return new TextDecoder("windows-1256").decode(bytes);
  }
}

/** Phones' browsers mostly can't show a PDF inside a page: it would be a blank box. */
const canShowPdf = () => navigator.pdfViewerEnabled !== false;

/* ─────────────────────────────── viewer ─────────────────────────────── */

const barBtn =
  "inline-flex h-[40px] shrink-0 items-center justify-center gap-6 rounded-[10px] px-10 text-body-sm font-semibold text-white/90 hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-50";

function Viewer({
  files,
  index,
  onIndexChange,
  onClose,
}: {
  files: PreviewFile[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const file = files[index];
  const kind = fileKind(file.file_type, file.title);
  const cache = useRef(new Map<string, Loaded>());
  // Tagged with the file it belongs to, so a switch never shows the old file
  // in the new file's renderer for a frame.
  const [tagged, setTagged] = useState<{ id: string; s: State }>({ id: file.id, s: { status: "loading", progress: null } });
  const state: State = tagged.id === file.id ? tagged.s : { status: "loading", progress: null };
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const hasPrev = index > 0;
  const hasNext = index < files.length - 1;

  // Load the current file (cached per open viewer; only previewable kinds).
  useEffect(() => {
    const id = file.id;
    const setState = (s: State) => setTagged({ id, s });
    const hit = cache.current.get(id);
    if (hit) {
      setState({ status: "ready", data: hit });
      return;
    }
    if (!previewable(kind) || (kind === "pdf" && !canShowPdf())) {
      setState({ status: "unsupported" });
      return;
    }
    const ctrl = new AbortController();
    setState({ status: "loading", progress: null });
    let shown = -1;
    fetchMaterial(file, kind, ctrl.signal, (p) => {
      // One update per whole percent, not per network chunk.
      const pct = Math.floor(p * 100);
      if (pct !== shown) {
        shown = pct;
        setState({ status: "loading", progress: p });
      }
    })
      .then((data) => {
        if (ctrl.signal.aborted) {
          if (data.url) URL.revokeObjectURL(data.url);
          return;
        }
        cache.current.set(id, data);
        setState({ status: "ready", data });
      })
      .catch((e) => {
        if (ctrl.signal.aborted || (e as Error).name === "AbortError") return;
        setState({ status: "error", message: errorMessage(e, "تعذّر تحميل الملف. حاول مرة أخرى") });
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, attempt]);

  // Closing the viewer releases every object URL it made.
  useEffect(() => {
    const map = cache.current;
    return () => {
      for (const d of map.values()) if (d.url) URL.revokeObjectURL(d.url);
      map.clear();
    };
  }, []);

  // Freeze the page behind (window on phones, the admin panel on desktop),
  // move focus in, and give it back on close.
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const root = document.querySelector<HTMLElement>("[data-scroll-root]");
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = root?.style.overflow ?? "";
    document.body.style.overflow = "hidden";
    if (root) root.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = bodyOverflow;
      if (root) root.style.overflow = rootOverflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  // Keyboard: Esc closes; arrows move between files. In RTL the next file sits
  // to the left, so ← = next and → = previous.
  const keys = useRef({ hasPrev, hasNext, index, onIndexChange, onClose });
  keys.current = { hasPrev, hasNext, index, onIndexChange, onClose };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        k.onClose();
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      // Arrow keys seek inside a focused player; leave them alone there.
      if (t && (t.closest("video, audio, input, textarea, select") || t.isContentEditable)) return;
      const rtl = getComputedStyle(document.documentElement).direction === "rtl";
      const forward = (e.key === "ArrowLeft") === rtl;
      if (forward && k.hasNext) k.onIndexChange(k.index + 1);
      else if (!forward && k.hasPrev) k.onIndexChange(k.index - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Tab stays in the viewer: the page behind it is covered.
  function onTab(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Tab") return;
    const all = [...(rootRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), iframe, video, audio") ?? [])];
    const from = e.shiftKey ? all[0] : all[all.length - 1];
    if (document.activeElement !== from) return;
    e.preventDefault();
    (e.shiftKey ? all[all.length - 1] : all[0]).focus();
  }

  async function download() {
    if (state.status === "ready") {
      saveBlob(state.data.blob, state.data.filename || file.title);
      return;
    }
    setDownloading(true);
    try {
      await downloadFile(`/materials/${file.id}/download`, file.title);
    } catch (e) {
      toast.error(errorMessage(e, "تعذّر تنزيل الملف"));
    } finally {
      setDownloading(false);
    }
  }

  const size = formatBytes(file.size_bytes ?? (state.status === "ready" ? state.data.blob.size : null));
  const Icon = ICONS[kind];

  let body: ReactNode;
  if (state.status === "loading") {
    body = <LoadingView kind={kind} progress={state.progress} />;
  } else if (state.status === "error") {
    body = (
      <CenterCard>
        <span className="flex size-[64px] items-center justify-center rounded-pills bg-white/10 text-white">
          <AlertCircle className="size-[30px]" aria-hidden />
        </span>
        <p className="text-body font-bold text-white">{state.message}</p>
        <div className="flex flex-wrap justify-center gap-8">
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className={`${barBtn} border border-white/25`}>
            <RefreshCw className="size-[16px]" aria-hidden />
            إعادة المحاولة
          </button>
          <DownloadButton busy={downloading} onClick={download} />
        </div>
      </CenterCard>
    );
  } else if (state.status === "unsupported") {
    body = (
      <CenterCard>
        <span className="flex size-[96px] items-center justify-center rounded-[24px] bg-white/10 text-white">
          <Icon className="size-[48px]" aria-hidden />
        </span>
        <div className="flex flex-col items-center gap-4">
          <p className="max-w-[28rem] break-words text-body font-bold text-white">{file.title}</p>
          <p className="text-caption text-white/60">
            {KIND_LABEL[kind]}
            {size && (
              <>
                {" · "}
                <bdi dir="ltr" className="font-numeric">{size}</bdi>
              </>
            )}
          </p>
        </div>
        <p className="text-body-sm text-white/80">
          {kind === "pdf" ? "متصفحك لا يعرض ملفات PDF داخل الصفحة. نزّل الملف لفتحه" : "المعاينة غير متاحة لهذا النوع من الملفات"}
        </p>
        <DownloadButton busy={downloading} onClick={download} />
      </CenterCard>
    );
  } else {
    const d = state.data;
    if (kind === "pdf") {
      body = (
        <div className="size-full p-0 sm:px-[72px] sm:py-16">
          <iframe src={d.url!} title={file.title} className="size-full rounded-none bg-white sm:rounded-[8px]" />
        </div>
      );
    } else if (kind === "image") {
      body = <ImageView key={file.id} url={d.url!} alt={file.title} />;
    } else if (kind === "video") {
      body = (
        <div className="flex size-full items-center justify-center p-8 sm:px-[72px] sm:py-16">
          <video key={file.id} src={d.url!} controls playsInline className="max-h-full max-w-full rounded-[8px] bg-black" />
        </div>
      );
    } else if (kind === "audio") {
      body = (
        <CenterCard>
          <span className="flex size-[96px] items-center justify-center rounded-[24px] bg-white/10 text-white">
            <FileAudio className="size-[48px]" aria-hidden />
          </span>
          <p className="max-w-[28rem] break-words text-body font-bold text-white">{file.title}</p>
          <audio key={file.id} src={d.url!} controls className="w-[min(480px,85vw)]" />
        </CenterCard>
      );
    } else {
      body = (
        <div className="size-full overflow-auto px-12 py-16 sm:px-[72px]">
          <pre
            dir="auto"
            className="mx-auto w-full max-w-[960px] whitespace-pre-wrap break-words rounded-[10px] bg-white/[0.06] p-16 font-mono text-body-sm leading-6 text-white/90"
          >
            {d.text}
          </pre>
          {d.truncated && (
            <p className="mx-auto mt-12 max-w-[960px] text-center text-caption text-white/60">
              يُعرض الجزء الأول فقط من الملف لكبر حجمه. نزّله لعرضه كاملًا.
            </p>
          )}
        </div>
      );
    }
  }

  return createPortal(
    <div
      ref={rootRef}
      onKeyDown={onTab}
      role="dialog"
      aria-modal="true"
      aria-label={`معاينة ${file.title}`}
      className="fixed inset-0 z-[80] flex flex-col bg-[#0f0d12]/95 text-white backdrop-blur-sm animate-fade-in"
    >
      {/* Top bar */}
      <header className="flex h-[60px] shrink-0 items-center gap-8 border-b border-white/10 bg-black/40 px-8 sm:gap-12 sm:px-16">
        <span className="flex size-[36px] shrink-0 items-center justify-center rounded-[10px] bg-white/10">
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-body-sm font-bold text-white sm:text-body">{file.title}</h2>
          <p className="truncate text-caption text-white/60">
            {KIND_LABEL[kind]}
            {size && (
              <>
                {" · "}
                <bdi dir="ltr" className="font-numeric">{size}</bdi>
              </>
            )}
          </p>
        </div>
        {files.length > 1 && (
          <span className="shrink-0 whitespace-nowrap rounded-pills bg-white/10 px-10 py-4 text-caption font-semibold text-white/85">
            <span className="font-numeric">{index + 1}</span> من <span className="font-numeric">{files.length}</span>
          </span>
        )}
        {kind === "pdf" && state.status === "ready" && (
          <a href={state.data.url!} target="_blank" rel="noopener noreferrer" className={barBtn} title="فتح في تبويب جديد">
            <ExternalLink className="size-[18px]" aria-hidden />
            <span className="sr-only">فتح في تبويب جديد</span>
          </a>
        )}
        <button type="button" onClick={download} disabled={downloading} className={barBtn} title="تنزيل">
          {downloading ? <Loader2 className="size-[18px] animate-spin" aria-hidden /> : <Download className="size-[18px]" aria-hidden />}
          <span className="hidden sm:inline">تنزيل</span>
          <span className="sr-only sm:hidden">تنزيل</span>
        </button>
        <button ref={closeRef} type="button" onClick={onClose} className={barBtn} aria-label="إغلاق المعاينة" title="إغلاق (Esc)">
          <X className="size-[20px]" aria-hidden />
        </button>
      </header>

      {/* Body + side arrows (RTL: previous on the right, next on the left) */}
      <div className="relative min-h-0 flex-1">
        {body}
        {hasPrev && (
          <NavArrow side="start" label="الملف السابق" onClick={() => onIndexChange(index - 1)}>
            <ChevronRight className="size-[24px]" aria-hidden />
          </NavArrow>
        )}
        {hasNext && (
          <NavArrow side="end" label="الملف التالي" onClick={() => onIndexChange(index + 1)}>
            <ChevronLeft className="size-[24px]" aria-hidden />
          </NavArrow>
        )}
      </div>
    </div>,
    document.body,
  );
}

function NavArrow({ side, label, onClick, children }: { side: "start" | "end"; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`absolute top-1/2 z-[1] flex size-[44px] -translate-y-1/2 items-center justify-center rounded-pills bg-black/55 text-white shadow-pop hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:size-[48px] ${
        side === "start" ? "start-8 sm:start-12" : "end-8 sm:end-12"
      }`}
    >
      {children}
    </button>
  );
}

function CenterCard({ children }: { children: ReactNode }) {
  return (
    <div className="flex size-full items-center justify-center overflow-auto p-24">
      <div className="flex flex-col items-center gap-16 text-center">{children}</div>
    </div>
  );
}

function DownloadButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex h-[44px] items-center justify-center gap-8 rounded-buttons bg-aubergine px-20 text-body-sm font-semibold text-white shadow-subtle-2 hover:bg-plum-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-60"
    >
      {busy ? <Loader2 className="size-[16px] animate-spin" aria-hidden /> : <Download className="size-[16px]" aria-hidden />}
      تنزيل الملف
    </button>
  );
}

function LoadingView({ kind, progress }: { kind: FileKind; progress: number | null }) {
  const pct = progress != null ? Math.round(progress * 100) : null;
  return (
    <div className="flex size-full items-center justify-center p-16 sm:px-[72px]" aria-busy="true">
      <div
        className={`relative flex animate-pulse items-center justify-center rounded-[12px] bg-white/[0.06] ${
          kind === "pdf" ? "h-full w-[min(760px,100%)]" : kind === "audio" ? "h-[160px] w-[min(480px,100%)]" : "aspect-video w-[min(900px,100%)]"
        }`}
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-10">
        <Loader2 className="size-[28px] animate-spin text-white/80" aria-hidden />
        <p className="text-body-sm font-semibold text-white/80">
          جارٍ تحميل الملف{pct != null && <>... <bdi dir="ltr" className="font-numeric">{pct}%</bdi></>}
        </p>
        {pct != null && (
          <div className="h-[4px] w-[180px] overflow-hidden rounded-pills bg-white/15">
            <div className="h-full rounded-pills bg-white/80" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Fit-to-screen picture; a click toggles 1x / 2x around the clicked point. */
function ImageView({ url, alt }: { url: string; alt: string }) {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState<1 | 2>(1);
  const focal = useRef<{ fx: number; fy: number } | null>(null);

  useLayoutEffect(() => {
    if (!nat) return;
    const calc = () => {
      const el = box.current;
      if (!el) return;
      const pad = 32;
      setFit(Math.min(1, (el.clientWidth - pad) / nat.w, (el.clientHeight - pad) / nat.h));
    };
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, [nat]);

  // After zooming in, scroll so the clicked point sits in the middle.
  useLayoutEffect(() => {
    const el = box.current;
    const pic = img.current;
    if (!el || !pic) return;
    if (zoom === 2 && focal.current) {
      el.scrollLeft = pic.offsetLeft + focal.current.fx * pic.offsetWidth - el.clientWidth / 2;
      el.scrollTop = pic.offsetTop + focal.current.fy * pic.offsetHeight - el.clientHeight / 2;
    } else {
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
  }, [zoom]);

  const width = nat ? Math.max(1, Math.round(nat.w * fit * zoom)) : undefined;
  return (
    // ltr scroll box: plain scrollLeft math (RTL scroll offsets are negative).
    <div ref={box} dir="ltr" className="relative size-full overflow-auto">
      <div className="flex min-h-full min-w-full w-max items-center justify-center p-16">
        <img
          ref={img}
          src={url}
          alt={alt}
          draggable={false}
          onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            focal.current = { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
            setZoom((z) => (z === 1 ? 2 : 1));
          }}
          title={zoom === 1 ? "اضغط للتكبير" : "اضغط للتصغير"}
          style={width ? { width, maxWidth: "none" } : { maxWidth: "100%", maxHeight: "100%" }}
          className={`select-none rounded-[4px] ${zoom === 1 ? "cursor-zoom-in" : "cursor-zoom-out"} ${nat ? "" : "opacity-0"}`}
        />
      </div>
    </div>
  );
}

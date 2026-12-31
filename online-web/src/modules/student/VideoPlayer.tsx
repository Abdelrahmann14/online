import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode, type Ref } from "react";
import {
  AlertCircle,
  Gauge,
  Keyboard,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
} from "@/components/icons";

// Minimal YouTube IFrame API typings (only what we use).
declare global {
  interface Window {
    YT?: {
      Player: new (el: HTMLElement, opts: YTPlayerOptions) => YTPlayer;
      PlayerState: { UNSTARTED: number; ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}
type YTPlayer = {
  destroy: () => void;
  getDuration?: () => number;
  playVideo?: () => void;
  pauseVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime?: () => number;
  getPlayerState?: () => number;
  setPlaybackRate?: (rate: number) => void;
  setVolume?: (v: number) => void;
  getVolume?: () => number;
  mute?: () => void;
  unMute?: () => void;
  isMuted?: () => boolean;
  getVideoLoadedFraction?: () => number;
  getIframe?: () => HTMLIFrameElement;
};
type YTPlayerOptions = {
  videoId: string;
  host?: string;
  playerVars?: Record<string, number | string>;
  events?: {
    onStateChange?: (e: { data: number }) => void;
    onReady?: (e: { target: YTPlayer }) => void;
    onError?: (e: { data: number }) => void;
  };
  width?: number | string;
  height?: number | string;
};

let apiPromise: Promise<void> | null = null;
/** YouTube's player script, loaded once. Rejects when it could not be reached; asking again tries again. */
export function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<void>((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    window.onYouTubeIframeAPIReady = () => resolve();
    tag.onerror = () => {
      tag.remove();
      forgetYouTubeApi();
      reject(new Error("The YouTube player script did not load"));
    };
    document.head.appendChild(tag);
  });
  return apiPromise;
}

/** The script loads a second one by itself and says nothing when that fails: start over on the next try. */
function forgetYouTubeApi() {
  if (window.YT?.Player) return;
  apiPromise = null;
  delete window.YT;
}

/** How long YouTube may take to answer before the student is told and can try again. */
const LOAD_TIMEOUT_MS = 25_000;

/** What the lecture page can ask of the player (notes pin the current moment). */
export type PlayerHandle = {
  /** Null until the video was started: there is no moment to speak of yet. */
  currentTime: () => number | null;
  seek: (seconds: number) => void;
  pause: () => void;
};

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SHORTCUTS: [string, string][] = [
  ["مسافة / K", "تشغيل وإيقاف"],
  ["← / →", "رجوع وتقديم 5 ثوان"],
  ["J / L", "رجوع وتقديم 10 ثوان"],
  ["↑ / ↓", "الصوت"],
  ["M", "كتم الصوت"],
  ["F", "ملء الشاشة"],
  ["T", "وضع المسرح"],
  ["< / >", "السرعة"],
  ["0 - 9", "الانتقال إلى جزء من الفيديو"],
];

/** The key as on a Latin keyboard: with the Arabic layout on, K types «ن» and the shortcuts would be dead. */
export function latinKey(e: globalThis.KeyboardEvent): string {
  if (e.key.length !== 1 || e.key <= "~") return e.key.toLowerCase();
  const m = /^(?:Key|Digit)(\w)$/.exec(e.code);
  return m ? m[1].toLowerCase() : e.code === "Comma" ? "," : e.code === "Period" ? "." : e.key;
}

/**
 * Locked-down YouTube player: YouTube's own controls, keyboard, links and
 * context menu are all unreachable (the iframe takes no pointer events and a
 * shield sits over it), so there is no "watch on YouTube", title link, share
 * or suggested-videos path out. Our own controls drive it through the API,
 * and a drifting watermark carries the student's name + phone so any screen
 * recording that leaks points back to its source.
 */
export function VideoPlayer({
  itemId,
  videoId,
  watermark,
  theater,
  onTheater,
  onEnded,
  ref,
}: {
  itemId: string;
  videoId: string;
  watermark?: string;
  theater: boolean;
  onTheater: () => void;
  onEnded: () => void;
  ref?: Ref<PlayerHandle>;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const endedRef = useRef(false);
  // Latest callback via ref: the player is built once per videoId. Depending on
  // `onEnded` directly rebuilt (and restarted) the video on every parent render.
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const [ready, setReady] = useState(false);
  const [state, setState] = useState<"idle" | "playing" | "paused" | "buffering" | "ended">("idle");
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [volume, setVolume] = useState(100);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [menu, setMenu] = useState<null | "speed" | "keys">(null);
  const [fullscreen, setFullscreen] = useState(false);
  /** Fills the screen by itself where the browser has no full screen for a page's element (iPhone). */
  const [filled, setFilled] = useState(false);
  /** YouTube could not be reached, or refused the video. */
  const [failed, setFailed] = useState<null | "load" | "video">(null);
  const [tries, setTries] = useState(0);
  const [chrome, setChrome] = useState(true);
  const [flash, setFlash] = useState<string | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  /** A jump asked for before the first play; applied once playback starts. */
  const pendingSeek = useRef<number | null>(null);
  /** Where the video stands, for going on from there when the player has to be built again. */
  const reached = useRef(0);

  /* ── Build / tear down the YouTube player ── */
  useEffect(() => {
    let cancelled = false;
    endedRef.current = false;
    pendingSeek.current = reached.current > 0 ? reached.current : null;
    setReady(false);
    setState("idle");
    setFailed(null);
    const slow = window.setTimeout(() => {
      forgetYouTubeApi();
      setFailed("load");
    }, LOAD_TIMEOUT_MS);
    // YT replaces its mount node with an iframe, so give it a node React doesn't own.
    const mount = document.createElement("div");
    const host = hostRef.current;
    host?.appendChild(mount);

    const build = () => {
      if (cancelled || !window.YT) return;
      playerRef.current = new window.YT.Player(mount, {
        videoId,
        host: "https://www.youtube-nocookie.com",
        playerVars: {
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          cc_load_policy: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            window.clearTimeout(slow);
            setFailed(null);
            const frame = e.target.getIframe?.();
            if (frame) {
              // Out of the tab order and away from assistive tech: the shield is the control surface.
              frame.setAttribute("tabindex", "-1");
              frame.setAttribute("aria-hidden", "true");
              frame.setAttribute("title", "الفيديو");
            }
            const d = e.target.getDuration?.() ?? 0;
            setDuration(d);
            setVolume(e.target.getVolume?.() ?? 100);
            setMuted(e.target.isMuted?.() ?? false);
            if (rate !== 1) e.target.setPlaybackRate?.(rate); // built again: as the student had it
            // Every visit starts from 0:00 (no saved position), unless a moment was linked.
            setReady(true);
          },
          onStateChange: (e) => {
            const S = window.YT?.PlayerState;
            if (!S) return;
            if (e.data === S.PLAYING) {
              if (pendingSeek.current != null) {
                const to = pendingSeek.current;
                pendingSeek.current = null;
                if (to > 0) playerRef.current?.seekTo?.(to, true);
              }
              endedRef.current = false;
              setState("playing");
            }
            else if (e.data === S.PAUSED) setState("paused");
            else if (e.data === S.BUFFERING) setState("buffering");
            else if (e.data === S.ENDED) {
              setState("ended");
              if (!endedRef.current) {
                endedRef.current = true;
                onEndedRef.current();
              }
            }
          },
          onError: () => {
            window.clearTimeout(slow);
            if (!cancelled) setFailed("video");
          },
        },
      });
    };
    loadYouTubeApi().then(build, () => {
      window.clearTimeout(slow);
      if (!cancelled) setFailed("load");
    });

    return () => {
      cancelled = true;
      window.clearTimeout(slow);
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
      // Clear via the node captured above: under StrictMode's dev re-mount
      // hostRef.current can already be null here.
      if (host) host.innerHTML = "";
    };
  }, [videoId, itemId, tries]);

  /* ── Clock: poll while playing ── */
  useEffect(() => {
    if (state !== "playing" && state !== "buffering") return;
    const t = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      const now = p.getCurrentTime?.() ?? 0;
      reached.current = now;
      setTime(now);
      setLoaded(p.getVideoLoadedFraction?.() ?? 0);
      const d = p.getDuration?.() ?? 0;
      if (d) setDuration(d);
    }, 250);
    return () => window.clearInterval(t);
  }, [state]);

  useEffect(() => {
    const on = () => setFullscreen(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  useEffect(() => {
    if (!filled) return;
    // An entrance animation that ended still leaves its transform on the page
    // around the player, and "fixed" would then mean fixed to that.
    for (let el = wrapRef.current?.parentElement; el; el = el.parentElement) {
      if (getComputedStyle(el).transform !== "none") el.style.animation = "none";
    }
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, [filled]);

  /* ── Actions ── */
  const play = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (state === "ended") {
      endedRef.current = false;
      p.seekTo?.(0, true);
    }
    p.playVideo?.();
  }, [state]);
  const pause = useCallback(() => playerRef.current?.pauseVideo?.(), []);
  const toggle = () => (state === "playing" || state === "buffering" ? pause() : play());

  const seek = useCallback(
    (to: number) => {
      const p = playerRef.current;
      if (!p) return;
      const d = p.getDuration?.() || duration;
      const t = Math.max(0, Math.min(d ? d - 0.5 : to, to));
      reached.current = t;
      if (state === "idle") pendingSeek.current = t;
      else p.seekTo?.(t, true);
      setTime(t);
      if (state === "ended") setState("paused");
    },
    [duration, state],
  );
  const skip = (by: number) => {
    seek((state === "idle" ? time : (playerRef.current?.getCurrentTime?.() ?? time)) + by);
    setFlash(by > 0 ? `+${by}` : `${by}`);
  };

  const applyVolume = (v: number) => {
    const p = playerRef.current;
    const nv = Math.max(0, Math.min(100, Math.round(v)));
    p?.setVolume?.(nv);
    if (nv > 0 && muted) {
      p?.unMute?.();
      setMuted(false);
    }
    setVolume(nv);
  };
  const toggleMute = () => {
    const p = playerRef.current;
    if (muted) p?.unMute?.();
    else p?.mute?.();
    setMuted(!muted);
  };
  const applyRate = (r: number) => {
    playerRef.current?.setPlaybackRate?.(r);
    setRate(r);
    setMenu(null);
    setFlash(`${r}x`);
  };
  const toggleFullscreen = () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else if (filled || !document.fullscreenEnabled || !el.requestFullscreen) setFilled(!filled);
    else el.requestFullscreen().catch(() => setFilled(true));
  };

  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 650);
    return () => window.clearTimeout(t);
  }, [flash]);

  // Hand the page what it needs for notes / questions.
  useEffect(() => {
    if (!ref) return;
    const handle: PlayerHandle = {
      currentTime: () => {
        const at = state === "idle" ? pendingSeek.current : playerRef.current?.getCurrentTime?.();
        return at == null ? null : Math.floor(at);
      },
      seek: (s) => {
        seek(s);
        playerRef.current?.playVideo?.();
      },
      pause,
    };
    if (typeof ref === "function") ref(handle);
    else ref.current = handle;
    return () => {
      // A player that is gone has no moment to pin a question to.
      if (typeof ref === "function") ref(null);
      else ref.current = null;
    };
  }, [ref, seek, pause, state]);

  /* ── Controls auto-hide while playing ── */
  const wake = () => {
    setChrome(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setChrome(false), 2600);
  };
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);
  const playing = state === "playing" || state === "buffering";
  const showChrome = !playing || chrome || menu != null;
  const full = fullscreen || filled;
  // On a touch screen nothing moves over the video to start the countdown.
  useEffect(() => {
    if (playing) wake();
  }, [playing]);

  const onKey = (e: globalThis.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    // Typing a note or a question, or using another control: leave the keys alone.
    const t = e.target as HTMLElement | null;
    if (t?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='dialog']")) return;
    if ((e.key === " " || e.key === "Enter") && t?.closest("button, a") && !wrapRef.current?.contains(t)) return;
    const k = latinKey(e);
    const d = duration;
    let handled = true;
    if (k === " " || k === "k") toggle();
    else if (k === "arrowright") skip(5);
    else if (k === "arrowleft") skip(-5);
    else if (k === "l") skip(10);
    else if (k === "j") skip(-10);
    else if (k === "arrowup") applyVolume(volume + 10);
    else if (k === "arrowdown") applyVolume(volume - 10);
    else if (k === "m") toggleMute();
    else if (k === "f") toggleFullscreen();
    else if (k === "t") onTheater();
    else if (k === ">" || k === ".") applyRate(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(rate) + 1)]);
    else if (k === "<" || k === ",") applyRate(SPEEDS[Math.max(0, SPEEDS.indexOf(rate) - 1)]);
    else if (/^[0-9]$/.test(k) && d) seek((d * Number(k)) / 10);
    else if (k === "escape" && (menu || filled)) {
      if (menu) setMenu(null);
      else setFilled(false);
    } else handled = false;
    if (handled) {
      e.preventDefault();
      wake();
    }
  };

  // Shortcuts work anywhere on the page, not only while the player has focus.
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;
  const pct = duration ? (time / duration) * 100 : 0;

  return (
    <div
      ref={wrapRef}
      tabIndex={0}
      role="region"
      aria-label="مشغل الفيديو. اضغط مسافة للتشغيل والإيقاف"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      // A finger "leaves" on every tap: only a mouse shows and hides the controls by moving.
      onPointerMove={(e) => e.pointerType !== "touch" && wake()}
      onPointerLeave={(e) => e.pointerType !== "touch" && playing && setChrome(false)}
      className={`group/player w-full select-none overflow-hidden bg-black outline-none focus-visible:ring-2 focus-visible:ring-aubergine/60 ${
        filled ? "fixed inset-0 z-[60] h-[100dvh]" : "relative aspect-video"
      } ${full ? "" : "rounded-[14px]"} ${showChrome ? "" : "cursor-none"}`}
    >
      {/* The iframe: visible, never reachable. It is 160px taller than the
          frame and shifted up 80px: the video keeps its width (so it still
          fills the frame exactly), while YouTube's title bar, channel link
          and logo land in the cropped-off strips above and below. */}
      <div
        ref={hostRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 [&>*]:!absolute [&>*]:!inset-x-0 [&>*]:!top-[-80px] [&>*]:!h-[calc(100%+160px)] [&>*]:!w-full [&>*:not(:last-child)]:hidden"
      />

      {/* Shield: every click lands here, not on YouTube. */}
      <div
        className="absolute inset-0"
        onClick={() => {
          setMenu(null);
          // Touch: the first tap on a playing video only brings the controls back.
          if (playing && !showChrome) return wake();
          if (ready) toggle();
        }}
        onDoubleClick={toggleFullscreen}
      />

      {watermark && <Watermark text={watermark} />}

      {/* Before the first play / paused / ended: cover YouTube's title, suggestions and end screen. */}
      {(state === "idle" || state === "paused" || state === "ended") && (
        <div
          className={`pointer-events-none absolute inset-0 flex items-center justify-center ${
            state === "idle" ? "bg-[#101012]" : "bg-black/65 backdrop-blur-md"
          }`}
        >
          {failed ? null : !ready ? (
            <Loader2 className="size-[40px] animate-spin text-white/80" aria-hidden />
          ) : (
            <button
              type="button"
              onClick={play}
              className="pointer-events-auto flex size-[76px] items-center justify-center rounded-full bg-white/95 text-[#1d1c1d] shadow-[0_12px_40px_rgba(0,0,0,0.45)] transition hover:scale-105 hover:bg-white sm:size-[88px]"
              aria-label={state === "ended" ? "إعادة المشاهدة من البداية" : "تشغيل"}
            >
              {state === "ended" ? <RotateCcw className="size-[32px]" /> : <Play className="ms-[4px] size-[34px] fill-current" />}
            </button>
          )}
          {ready && state === "ended" && (
            <p className="absolute bottom-[18%] hidden text-body-sm font-semibold text-white sm:block">انتهى الفيديو · أعد المشاهدة</p>
          )}
        </div>
      )}

      {failed && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-12 bg-[#101012] px-24 text-center text-white">
          <AlertCircle className="size-[32px] text-white/80" aria-hidden />
          <p className="text-body-sm font-semibold">
            {failed === "load" ? "تعذّر تحميل الفيديو. تأكد من الإنترنت." : "تعذّر تشغيل الفيديو. إذا تكرر ذلك، فأخبر المدرس."}
          </p>
          <button
            type="button"
            onClick={() => setTries((n) => n + 1)}
            className="rounded-pills bg-white/95 px-20 py-8 text-body-sm font-semibold text-[#1d1c1d] transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {state === "buffering" && !failed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 className="size-[40px] animate-spin text-white/85" aria-hidden />
        </div>
      )}

      {flash && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <span className="animate-fade-in rounded-pills bg-black/60 px-16 py-8 font-numeric text-title font-bold text-white" dir="ltr">
            {flash}
          </span>
        </div>
      )}

      {/* Controls. Only the bar and the buttons take taps: on a phone the shaded
          strip reaches over the middle, where the big play button is. */}
      <div
        dir="ltr"
        onPointerDown={wake}
        onFocus={wake}
        className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-6 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-12 pb-10 pt-40 text-white transition-opacity duration-200 sm:px-16 ${
          showChrome && ready && !failed ? "opacity-100 [&>div]:pointer-events-auto" : "opacity-0"
        }`}
      >
        {/* Phones: above the bar, the row of buttons has no room for it. */}
        <span className="font-numeric text-caption tabular-nums text-white/90 sm:hidden">
          {clock(time)} <span className="text-white/50">/ {clock(duration)}</span>
        </span>
        <SeekBar time={time} duration={duration} loaded={loaded} pct={pct} onSeek={seek} />

        <div className="flex items-center gap-4 sm:gap-8">
          <CtlButton label={playing ? "إيقاف مؤقت (K)" : "تشغيل (K)"} onClick={toggle}>
            {playing ? <Pause className="size-[22px] fill-current" /> : <Play className="size-[22px] fill-current" />}
          </CtlButton>
          <CtlButton label="رجوع 10 ثوان (J)" onClick={() => skip(-10)}>
            <RotateCcw className="size-[20px]" />
          </CtlButton>
          <CtlButton label="تقديم 10 ثوان (L)" onClick={() => skip(10)}>
            <RotateCw className="size-[20px]" />
          </CtlButton>

          <div className="group/vol flex items-center">
            <CtlButton label={muted ? "تشغيل الصوت (M)" : "كتم الصوت (M)"} onClick={toggleMute}>
              <VolumeIcon className="size-[20px]" />
            </CtlButton>
            <input
              type="range"
              min={0}
              max={100}
              value={muted ? 0 : volume}
              onChange={(e) => applyVolume(Number(e.target.value))}
              aria-label="مستوى الصوت"
              className="player-range hidden w-0 opacity-0 transition-all duration-200 focus:w-[84px] focus:opacity-100 group-hover/vol:w-[84px] group-hover/vol:opacity-100 sm:block"
              style={{ ["--fill" as string]: `${muted ? 0 : volume}%` }}
            />
          </div>

          <span className="ms-4 hidden whitespace-nowrap font-numeric text-caption tabular-nums text-white/90 sm:inline">
            {clock(time)} <span className="text-white/50">/ {clock(duration)}</span>
          </span>

          <div className="ms-auto flex items-center gap-[2px] sm:gap-6">
            <div className="relative">
              <CtlButton label="سرعة التشغيل" onClick={() => setMenu(menu === "speed" ? null : "speed")} active={menu === "speed"}>
                <Gauge className="size-[20px]" />
                <span className="font-numeric text-eyebrow font-semibold">{rate}x</span>
              </CtlButton>
              {menu === "speed" && (
                <Menu title="السرعة">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => applyRate(s)}
                      className={`flex w-full items-center justify-between gap-16 rounded-[8px] px-12 py-6 text-caption transition hover:bg-white/10 ${
                        s === rate ? "font-semibold text-white" : "text-white/75"
                      }`}
                    >
                      <span className="font-numeric">{s}x</span>
                      {s === 1 && <span className="text-eyebrow text-white/50">عادي</span>}
                    </button>
                  ))}
                </Menu>
              )}
            </div>
            <div className="relative hidden sm:block">
              <CtlButton label="اختصارات لوحة المفاتيح" onClick={() => setMenu(menu === "keys" ? null : "keys")} active={menu === "keys"}>
                <Keyboard className="size-[20px]" />
              </CtlButton>
              {menu === "keys" && (
                <Menu title="اختصارات لوحة المفاتيح" wide>
                  {SHORTCUTS.map(([k, v]) => (
                    <div key={k} dir="rtl" className="flex items-center justify-between gap-16 px-12 py-4 text-eyebrow">
                      <span className="text-white/80">{v}</span>
                      <kbd dir="ltr" className="rounded-[6px] bg-white/12 px-6 py-[1px] font-numeric text-eyebrow text-white">
                        {k}
                      </kbd>
                    </div>
                  ))}
                </Menu>
              )}
            </div>
            <span className="hidden lg:block">
              <CtlButton label={theater ? "الحجم العادي (T)" : "وضع المسرح (T)"} onClick={onTheater} active={theater}>
                <RectangleHorizontal className="size-[20px]" />
              </CtlButton>
            </span>
            <CtlButton label={full ? "خروج من ملء الشاشة (F)" : "ملء الشاشة (F)"} onClick={toggleFullscreen}>
              {full ? <Minimize className="size-[20px]" /> : <Maximize className="size-[20px]" />}
            </CtlButton>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Pieces ───────────────────────────── */

function CtlButton({
  label,
  onClick,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`flex h-[36px] min-w-[36px] items-center justify-center gap-4 rounded-[10px] px-6 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
        active ? "bg-white/15" : ""
      }`}
    >
      {children}
    </button>
  );
}

function Menu({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <div
      className={`absolute bottom-[44px] end-0 z-10 flex flex-col gap-[2px] rounded-[12px] bg-[#1d1c1d]/95 p-6 shadow-[0_16px_40px_rgba(0,0,0,0.5)] ring-1 ring-white/10 backdrop-blur ${
        wide ? "w-[250px]" : "w-[130px]"
      }`}
    >
      <p dir="rtl" className="px-12 pb-4 pt-[2px] text-eyebrow font-semibold text-white/55">
        {title}
      </p>
      {children}
    </div>
  );
}

function SeekBar({
  time,
  duration,
  loaded,
  pct,
  onSeek,
}: {
  time: number;
  duration: number;
  loaded: number;
  pct: number;
  onSeek: (t: number) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);

  const at = (clientX: number) => {
    const r = barRef.current?.getBoundingClientRect();
    if (!r || !duration) return 0;
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration;
  };
  const onDown = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(at(e.clientX));
  };
  const onMove = (e: PointerEvent) => {
    const t = at(e.clientX);
    setHover(t);
    if (drag != null) setDrag(t);
  };
  const onUp = (e: PointerEvent) => {
    if (drag != null) onSeek(at(e.clientX));
    setDrag(null);
  };
  const shown = drag != null && duration ? (drag / duration) * 100 : pct;

  return (
    <div
      ref={barRef}
      role="slider"
      tabIndex={-1}
      aria-label="شريط الفيديو"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${clock(time)} من ${clock(duration)}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
      className="group/seek relative flex h-[16px] cursor-pointer touch-none items-center"
    >
      <div className="relative h-[4px] w-full overflow-hidden rounded-full bg-white/25 transition-[height] group-hover/seek:h-[6px]">
        <div className="absolute inset-y-0 left-0 bg-white/35" style={{ width: `${loaded * 100}%` }} />
        <div className="absolute inset-y-0 left-0 bg-aubergine" style={{ width: `${shown}%` }} />
      </div>
      <span
        className="absolute size-[14px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_4px_rgba(97,31,105,0.45)] transition-transform group-hover/seek:scale-110"
        style={{ left: `${shown}%` }}
      />
      {hover != null && duration > 0 && (
        <span
          className="pointer-events-none absolute bottom-[20px] -translate-x-1/2 rounded-[6px] bg-black/85 px-6 py-[2px] font-numeric text-eyebrow text-white"
          style={{ left: `${(hover / duration) * 100}%` }}
        >
          {clock(hover)}
        </span>
      )}
    </div>
  );
}

/** Student name + phone, faint, hopping to a new spot every few seconds. */
function Watermark({ text }: { text: string }) {
  const [pos, setPos] = useState({ x: 8, y: 10 });
  useEffect(() => {
    const t = window.setInterval(() => setPos({ x: 4 + Math.random() * 58, y: 6 + Math.random() * 72 }), 6000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <span
      aria-hidden
      dir="auto"
      className="pointer-events-none absolute select-none whitespace-nowrap text-eyebrow font-semibold text-white/40 [text-shadow:0_1px_2px_rgba(0,0,0,0.6)] transition-[left,top] duration-[1500ms] ease-in-out sm:text-body-sm"
      style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
    >
      {text}
    </span>
  );
}

/** 754 → "12:34", 3754 → "1:02:34". */
export function clock(total: number): string {
  const s = Math.max(0, Math.floor(total || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

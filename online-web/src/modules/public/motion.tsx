import { Fragment, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

/* Landing motion, one idea: a teacher's pen. Headings are written from the
   right, then a gold pen underlines, circles or highlights the key words;
   frames, arrows and ticks are drawn. Everything else only fades in, and
   nothing loops. Every tween lives inside a `gsap.matchMedia` "no-preference"
   block, so with reduced motion the page renders exactly as authored: all the
   pen marks are already there, nothing moves. */

gsap.registerPlugin(useGSAP, ScrollTrigger);
// Some selections are legitimately empty (e.g. a heading with no pen mark).
gsap.config({ nullTargetWarn: false });

export { gsap, ScrollTrigger, useGSAP };

export const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/** Spread on any <path>: gives it the dash that `draw` pulls out. */
export const PEN = { "data-pen": true, pathLength: 1, strokeDasharray: "1 2" } as const;

/** How fast the pen moves: 1 = the durations as written below. */
const PEN_SPEED = 2;

/** Every landing sequence is one of these, so PEN_SPEED sets the pace of all. */
export function penTimeline(vars?: gsap.TimelineVars) {
  return gsap.timeline(vars).timeScale(PEN_SPEED);
}

type Targets = gsap.TweenTarget;

/** The line is drawn from its first point to its last. */
export function draw(tl: gsap.core.Timeline, t: Targets, at: gsap.Position, vars: gsap.TweenVars = {}) {
  return tl.from(t, { strokeDashoffset: 1.02, duration: 0.7, ease: "power2.inOut", ...vars }, at);
}

/** Text appears as it would be written in Arabic: from the right to the left. */
export function write(tl: gsap.core.Timeline, t: Targets, at: gsap.Position, vars: gsap.TweenVars = {}) {
  return tl.fromTo(
    t,
    { clipPath: "inset(-40% -5% -40% 105%)" },
    {
      clipPath: "inset(-40% -5% -40% -5%)",
      duration: 0.55,
      ease: "power1.inOut",
      stagger: 0.28,
      clearProps: "clipPath",
      ...vars,
    },
    at,
  );
}

/** The quiet entrance for everything the pen does not touch. */
export function appear(tl: gsap.core.Timeline, t: Targets, at: gsap.Position, vars: gsap.TweenVars = {}) {
  return tl.from(t, { y: 14, opacity: 0, duration: 0.6, ease: "power2.out", ...vars }, at);
}

/** Splits a line into words so they are written one after the other. Arabic
 *  letters join, so never split by character. */
export function Words({ text, className = "" }: { text: string; className?: string }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span data-word className={`inline-block ${className}`}>
            {w}
          </span>
          {i < words.length - 1 && " "}
        </Fragment>
      ))}
    </>
  );
}

const MARKS = {
  /* Out to the left and halfway back, like a quick double underline. */
  underline: {
    box: "0 0 200 20",
    d: "M197 8 C150 3 70 3 4 9 C60 7 130 8 176 16",
    width: 4,
    place: "start-0 top-[90%] h-[0.3em] w-full",
    opacity: 1,
  },
  circle: {
    box: "0 0 200 80",
    d: "M176 15 C120 -1 32 3 10 34 C-6 64 66 79 120 76 C182 72 205 47 189 25 C176 8 130 3 88 9",
    width: 3,
    place: "-start-[0.45em] -top-[0.12em] h-[calc(100%+0.24em)] w-[calc(100%+0.9em)]",
    opacity: 1,
  },
  highlight: {
    box: "0 0 200 40",
    d: "M196 21 C140 17 60 19 4 22",
    width: 30,
    place: "-start-[0.15em] top-[16%] h-[78%] w-[calc(100%+0.3em)]",
    opacity: 0.32,
  },
};

/** Wraps the key words of a heading and marks them with the gold pen. */
export function PenMark({ kind, children }: { kind: keyof typeof MARKS; children: ReactNode }) {
  const m = MARKS[kind];
  return (
    <span className="relative isolate inline-block">
      {children}
      <svg
        aria-hidden
        viewBox={m.box}
        preserveAspectRatio="none"
        className={`pointer-events-none absolute -z-10 overflow-visible ${m.place}`}
      >
        <path
          {...PEN}
          d={m.d}
          fill="none"
          stroke="var(--color-gold)"
          strokeWidth={m.width}
          strokeLinecap={kind === "highlight" ? "butt" : "round"}
          strokeLinejoin="round"
          opacity={m.opacity}
        />
      </svg>
    </span>
  );
}

/** A hand-drawn tick for the feature lists. */
export function PenTick({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={`overflow-visible ${className}`}>
      <path
        {...PEN}
        d="M21 4 C15 9 11 14 8.5 20 C7 17 5 15 2.5 13.5"
        fill="none"
        stroke="var(--color-gold-fg)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Counts a number up from zero to the authored text ("82%", "14") and returns
 *  the undo. The final value is kept aside: reverting a tween renders it at 0. */
export function countUp(el: HTMLElement, scrollTrigger?: ScrollTrigger.Vars): () => void {
  const raw = (el.dataset.countTo ??= el.textContent ?? "");
  const suffix = raw.replace(/[\d.]/g, "");
  const n = { v: 0 };
  gsap.to(n, {
    v: parseFloat(raw),
    duration: 0.8,
    ease: "power2.out",
    scrollTrigger,
    onUpdate: () => void (el.textContent = `${Math.round(n.v)}${suffix}`),
  });
  return () => void (el.textContent = raw);
}

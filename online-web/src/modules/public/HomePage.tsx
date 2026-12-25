import { useEffect, useRef, type RefObject } from "react";
import { Hero } from "./landing/Hero";
import { Inside } from "./landing/Inside";
import { Latest } from "./landing/Latest";
import { Stages } from "./landing/Stages";
import { Teacher } from "./landing/Teacher";
import { Team } from "./landing/Team";
import { appear, draw, gsap, MOTION_OK, penTimeline, ScrollTrigger, useGSAP, write } from "./motion";

/* Every statement on this page maps to a real capability of the platform:
   grades and courses (live), online and center courses, video lectures with
   view limits, free lectures opened without a code, codes (a grade code opens
   one paid lecture the student picks, an offer code opens the whole offer),
   offers with an EGP discount, exams as gates (videos open in any order,
   whatever comes after an exam opens once it was taken), timed MCQ exams
   scored automatically (result on submit or at the teacher's time), lecture
   files, questions under videos answered by the teacher, the notifications
   bell, results history and personal stats. Students create their own
   account (/signup), so the primary CTA is "create account". */

/** Adds `.is-visible` to `.reveal` children as they scroll into view. */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const pending = () =>
      root.querySelectorAll<HTMLElement>(".reveal:not(.is-visible)");
    if (!("IntersectionObserver" in window)) {
      pending().forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.12 },
    );
    pending().forEach((el) => io.observe(el));
    // Sections that render after data loads (the stage cards) mount later:
    // observe those too, or they'd stay invisible.
    const mo = new MutationObserver(() =>
      pending().forEach((el) => io.observe(el)),
    );
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);
  return ref;
}

export function HomePage() {
  const ref = useReveal();
  // Arriving via /#inside or another section link: scroll to that section.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id)
      requestAnimationFrame(() =>
        document.getElementById(id)?.scrollIntoView({ block: "start" }),
      );
  }, []);
  usePageMotion(ref);
  const progress = useReadingProgress();
  return (
    <div ref={ref} className="relative isolate overflow-x-clip pb-[12rem] sm:pb-[16rem]">
      {/* Reading progress: fills from the right (RTL start) as you scroll. */}
      <div
        aria-hidden
        ref={progress}
        className="fixed inset-x-0 top-0 z-[60] h-[3px] origin-right scale-x-0 bg-gold motion-reduce:hidden"
      />
      <Hero />
      <Stages />
      <Latest />
      <Inside />
      <Teacher />
      <Team />
      {/* Faint calligraphy rising to the right, standing on the footer. */}
      <div aria-hidden className="calligraphy pointer-events-none absolute bottom-0 right-0 -z-10" />
    </div>
  );
}

/** Fills the thin bar from 0 to 1. Measured on every scroll, never kept: the page
 *  gets longer or shorter as it loads, and a phone's address bar comes and goes. */
function useReadingProgress() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const paint = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const at = max > 0 ? window.scrollY / max : 0;
      // The last few pixels count as the end (fractions, zoom).
      bar.current!.style.transform = `scaleX(${at > 0.995 ? 1 : Math.max(0, at)})`;
    };
    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(document.body);
    window.addEventListener("scroll", paint, { passive: true });
    window.addEventListener("resize", paint);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", paint);
      window.removeEventListener("resize", paint);
    };
  }, []);
  return bar;
}

/* Scroll-driven motion for everything below the hero (the hero, the stage hub
   and the lecture demo run their own). Reduced motion: none of this runs. */
function usePageMotion(scope: RefObject<HTMLDivElement | null>) {
  useGSAP(
    () => {
      const root = scope.current!;
      // Whenever the page gets longer or shorter (courses arrive, a section is
      // left out, the font loads) the sections' starting points are measured again.
      let wait = 0;
      const ro = new ResizeObserver(() => {
        window.clearTimeout(wait);
        wait = window.setTimeout(() => ScrollTrigger.refresh(), 60);
      });
      ro.observe(root);
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(root);

        // Headings are written, then the pen marks the key words.
        q("[data-heading]").forEach((h) => {
          // A heading already on the first screen waits for the hero to finish.
          const delay = window.scrollY < 10 && h.getBoundingClientRect().top < window.innerHeight ? 1.5 : 0;
          const tl = penTimeline({ delay, trigger: h });
          write(tl, h.querySelectorAll("[data-word]"), 0);
          draw(tl, h.querySelectorAll("[data-pen]"), ">-0.1");
          appear(tl, h.querySelectorAll("[data-sub]"), "<0.2");
        });

        // Lecture steps: they settle one by one under their title.
        q("[data-feature]").forEach((row) => {
          const tl = penTimeline({ trigger: row });
          appear(tl, row.querySelectorAll("[data-point]"), 0, { y: 0, stagger: 0.12 });
        });
        const stage = q("[data-stage]")[0];
        penTimeline({ trigger: stage }).from(stage, { opacity: 0, duration: 0.9, ease: "power2.out" });
      });
      return () => {
        window.clearTimeout(wait);
        ro.disconnect();
      };
    },
    { scope },
  );
}

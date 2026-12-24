import { useEffect, useRef, type RefObject } from "react";
import { CodeBand } from "./landing/CodeBand";
import { Hero } from "./landing/Hero";
import { Inside } from "./landing/Inside";
import { Latest } from "./landing/Latest";
import { Stages } from "./landing/Stages";
import { Teacher } from "./landing/Teacher";
import { appear, draw, gsap, MOTION_OK, penTimeline, useGSAP, write } from "./motion";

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
  // Arriving via /#code or another section link: scroll to that section.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id)
      requestAnimationFrame(() =>
        document.getElementById(id)?.scrollIntoView({ block: "start" }),
      );
  }, []);
  usePageMotion(ref);
  return (
    <div ref={ref} className="overflow-x-clip pb-[6rem]">
      {/* Reading progress: fills from the right (RTL start) as you scroll. */}
      <div
        aria-hidden
        data-progress
        className="fixed inset-x-0 top-0 z-[60] h-[3px] origin-right scale-x-0 bg-gold motion-reduce:hidden"
      />
      <Hero />
      <Stages />
      <Latest />
      <Inside />
      <CodeBand />
      <Teacher />
    </div>
  );
}

/* Scroll-driven motion for everything below the hero (the hero, the stage hub
   and the lecture demo run their own). Reduced motion: none of this runs. */
function usePageMotion(scope: RefObject<HTMLDivElement | null>) {
  useGSAP(
    () => {
      const root = scope.current!;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(root);

        gsap.to(q("[data-progress]"), {
          scaleX: 1,
          ease: "none",
          scrollTrigger: { start: 0, end: "max", scrub: 0.3 },
        });

        // Headings are written, then the pen marks the key words.
        q("[data-heading]").forEach((h) => {
          // A heading already on the first screen waits for the hero to finish.
          const delay = window.scrollY < 10 && h.getBoundingClientRect().top < window.innerHeight ? 1.5 : 0;
          const tl = penTimeline({ delay, scrollTrigger: { trigger: h, start: "top 82%" } });
          write(tl, h.querySelectorAll("[data-word]"), 0);
          draw(tl, h.querySelectorAll("[data-pen]"), ">-0.1");
          appear(tl, h.querySelectorAll("[data-sub]"), "<0.2");
        });

        // Lecture steps: they settle one by one under their title.
        q("[data-feature]").forEach((row) => {
          const tl = penTimeline({ scrollTrigger: { trigger: row, start: "top 72%" } });
          appear(tl, row.querySelectorAll("[data-point]"), 0.4, { y: 0, stagger: 0.18 });
        });
        gsap.from(q("[data-stage]"), {
          opacity: 0,
          duration: 0.45,
          ease: "power2.out",
          scrollTrigger: { trigger: q("[data-stage]")[0], start: "top 80%" },
        });

        // Code card: the code is written on it, circled, then confirmed.
        const band = q("[data-band]")[0];
        if (band) {
          const card = band.querySelector("[data-band-card]");
          const tl = penTimeline({ scrollTrigger: { trigger: card, start: "top 78%" } });
          appear(tl, band.querySelectorAll("[data-kind]"), 0, { stagger: 0.15 });
          appear(tl, card, 0);
          // Latin code: written left to right.
          tl.fromTo(
            band.querySelectorAll("[data-code]"),
            { clipPath: "inset(-10% 100% -10% 0%)" },
            { clipPath: "inset(-10% 0% -10% 0%)", duration: 1.1, ease: "steps(10)", clearProps: "clipPath" },
            0.5,
          );
          draw(tl, band.querySelectorAll("[data-code-ring] [data-pen]"), ">-0.05", { duration: 0.8 });
          appear(tl, band.querySelectorAll("[data-ok]"), ">-0.15");
        }
      });
    },
    { scope },
  );
}

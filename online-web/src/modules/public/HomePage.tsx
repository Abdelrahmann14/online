import { useEffect, useRef, type RefObject } from "react";
import { CodeBand } from "./landing/CodeBand";
import { Faq } from "./landing/Faq";
import { Hero } from "./landing/Hero";
import { Inside } from "./landing/Inside";
import { Stages } from "./landing/Stages";
import { Teacher } from "./landing/Teacher";
import { appear, countUp, draw, gsap, MOTION_OK, penTimeline, useGSAP, write } from "./motion";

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
  // Arriving via /#account (e.g. from the login page): scroll to that section.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id)
      requestAnimationFrame(() =>
        document.getElementById(id)?.scrollIntoView({ block: "start" }),
      );
  }, []);
  usePageMotion(ref);
  return (
    <div ref={ref} className="overflow-x-clip">
      {/* Reading progress: fills from the right (RTL start) as you scroll. */}
      <div
        aria-hidden
        data-progress
        className="fixed inset-x-0 top-0 z-[60] h-[3px] origin-right scale-x-0 bg-gold motion-reduce:hidden"
      />
      <Hero />
      <Stages />
      <Inside />
      <CodeBand />
      <Teacher />
      <Faq />
    </div>
  );
}

/* Scroll-driven motion for everything below the hero (the hero, the stage hub
   and the screens stage run their own). Reduced motion: none of this runs. */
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

        // Feature texts: the title is written, the points are ticked one by one.
        q("[data-feature]").forEach((row) => {
          const tl = penTimeline({ scrollTrigger: { trigger: row, start: "top 72%" } });
          appear(tl, row.querySelectorAll("[data-feature-icon]"), 0);
          write(tl, row.querySelectorAll("h3"), 0.1, { duration: 0.8 });
          appear(tl, row.querySelectorAll("[data-point]"), 0.6, { y: 0, stagger: 0.18 });
          draw(tl, row.querySelectorAll("[data-point] [data-pen]"), 0.7, { duration: 0.4, stagger: 0.18 });
        });
        gsap.from(q("[data-stage]"), {
          opacity: 0,
          duration: 0.45,
          ease: "power2.out",
          scrollTrigger: { trigger: q("[data-feature]")[0], start: "top 75%" },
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

        // FAQ: the ruled lines are drawn, the questions settle on them.
        q("[data-faq]").forEach((faq) => {
          const tl = penTimeline({ scrollTrigger: { trigger: faq, start: "top 82%" } });
          tl.from(faq.querySelectorAll("[data-rule]"), {
            scaleX: 0,
            duration: 0.8,
            ease: "power2.inOut",
            stagger: 0.09,
          });
          appear(tl, faq.querySelectorAll("summary, details > p"), 0.3, { y: 0, stagger: 0.06 });
        });
      });
      mm.add(`${MOTION_OK} and (max-width: 1023px)`, () => {
        const q = gsap.utils.selector(root);
        const undo: (() => void)[] = [];
        q("[data-inline-frame]").forEach((frame) => {
          penTimeline({ scrollTrigger: { trigger: frame, start: "top 85%" } })
            .from(frame, { opacity: 0, duration: 0.7, ease: "power2.out" })
            .from(
              frame.querySelectorAll("[data-item]"),
              { opacity: 0, duration: 0.5, ease: "power2.out", stagger: 0.12 },
              "<0.2",
            );
          frame
            .querySelectorAll<HTMLElement>("[data-count]")
            .forEach((el) => undo.push(countUp(el, { trigger: frame, start: "top 85%" })));
        });
        return () => undo.forEach((f) => f());
      });
    },
    { scope },
  );
}

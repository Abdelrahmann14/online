import { useEffect, useRef, useState, type RefObject } from "react";
import { TOP_STUDENTS } from "@/config/features";
import { useCenters } from "./landing/centersApi";
import { usePublicOverview } from "./landing/overview";
import { useTeam } from "./landing/teamApi";
import { Centers } from "./landing/Centers";
import { Hero } from "./landing/Hero";
import { Inside } from "./landing/Inside";
import { Latest } from "./landing/Latest";
import { Schedule } from "./landing/Schedule";
import { Stages } from "./landing/Stages";
import { Teacher } from "./landing/Teacher";
import { Team } from "./landing/Team";
import { TopStudents } from "./landing/TopStudents";
import { useTopStudents } from "./landing/topStudentsApi";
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
    return () => io.disconnect();
  }, []);
  return ref;
}

export function HomePage() {
  const ref = useReveal();
  useArrival();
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
      {TOP_STUDENTS && <TopStudents />}
      <Teacher />
      <Schedule />
      <Centers />
      <Team />
      <Calligraphy />
    </div>
  );
}

/** Faint calligraphy rising to the right, standing on the footer. Its picture is
 *  fetched on the way down, not with the first screen. */
function Calligraphy() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "150% 0px" });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [near]);
  return (
    <div
      ref={ref}
      aria-hidden
      className={`pointer-events-none absolute bottom-0 right-0 -z-10 ${near ? "calligraphy" : "h-[20rem] w-full"}`}
    />
  );
}

/** Arriving by a section's link (/#inside): the page opens there. The lectures,
 *  the top students, the centers and the team come from the server, and what is above a section can change its
 *  height with them, so it is done again when they are in, unless the visitor
 *  has moved by then. */
function useArrival() {
  const overview = usePublicOverview();
  const team = useTeam();
  const centers = useCenters();
  const top = useTopStudents();
  const settled = !overview.isPending && !team.isPending && !centers.isPending && !(TOP_STUDENTS && top.isPending);
  const moved = useRef(false);
  useEffect(() => {
    const onMove = () => {
      moved.current = true;
    };
    const signs = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    signs.forEach((s) => window.addEventListener(s, onMove, { passive: true, once: true }));
    return () => signs.forEach((s) => window.removeEventListener(s, onMove));
  }, []);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id || moved.current) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [settled]);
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
      if (bar.current) bar.current.style.transform = `scaleX(${at > 0.995 ? 1 : Math.max(0, at)})`;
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

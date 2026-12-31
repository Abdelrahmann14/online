import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTheme } from "@/lib/theme";
import { draw, gsap, MOTION_OK, PenMark, penTimeline, useGSAP, Words, write } from "../motion";
import { WRAP } from "./shared";
import { createGlobe, type Globe } from "./studentGlobe";
import { GLOBE_FROM, topStudentPhotoUrl, useTopStudents, type TopStudent } from "./topStudentsApi";

/* The teacher's top students: a ball of their photos that turns by itself and by
   hand. Scrolling on, it opens into a wall of photos around the visitor, large
   enough to read the names, which is dragged to every side. */

/** Nothing to show (hidden by staff, or the server is away): no section. */
export function TopStudents() {
  const students = useTopStudents().data;
  const [plain, setPlain] = useState(() => !window.matchMedia(MOTION_OK).matches);
  if (!students?.length) return null;
  if (plain || students.length < GLOBE_FROM) return <Row students={students} />;
  return (
    <GlobeStage
      // Other photos = another globe.
      key={students.map((s) => s.id + s.photo_version + s.name).join()}
      students={students}
      onFail={() => setPlain(true)}
    />
  );
}

function Heading() {
  const ref = useRef<HTMLHeadingElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const h = ref.current!;
        const tl = penTimeline({ trigger: h });
        write(tl, h.querySelectorAll("[data-word]"), 0);
        draw(tl, h.querySelectorAll("[data-pen]"), ">-0.1");
      });
    },
    { scope: ref },
  );
  return (
    <h2 ref={ref} className="px-16 text-center text-heading-sm font-extrabold text-strong sm:text-heading">
      <Words text="الأوائل" />{" "}
      <PenMark kind="circle">
        <Words text="بتوعنا" className="text-brand" />
      </PenMark>
    </h2>
  );
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function GlobeStage({ students, onFail }: { students: TopStudent[]; onFail: () => void }) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLDivElement>(null);
  const globe = useRef<Globe | null>(null);
  const { theme } = useTheme();
  /** The wall is open and nobody has moved it yet: say that it moves. */
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    const g = createGlobe(
      host.current!,
      students.map((s) => ({ name: s.name, url: topStudentPhotoUrl(s) })),
      onFail,
    );
    if (!g) return onFail();
    globe.current = g;

    // The stage stays on the screen while the section scrolls past behind it;
    // how far that has come is how far the ball has opened. Measured on every
    // scroll, never kept: the page above gets longer or shorter as it loads.
    const follow = () => {
      const box = section.current!.getBoundingClientRect();
      const held = stage.current!.getBoundingClientRect();
      const at = clamp01((held.top - box.top) / Math.max(1, box.height - held.height));
      g.setOpen(clamp01((at - 0.08) / 0.7));
      const away = clamp01((at - 0.05) / 0.25);
      title.current!.style.opacity = String(1 - away);
      title.current!.style.transform = `translateY(${-28 * away}px)`;
      setOpen(at > 0.72);
    };
    follow();
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
      g.destroy();
      globe.current = null;
    };
    // The key above makes a new one for other students.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Photos at the edge of the ball fade into the page, whatever its colour.
    globe.current?.setPaper(getComputedStyle(document.documentElement).getPropertyValue("--color-canvas").trim() || "#f8f8f8");
  }, [theme]);

  // Drag and swipe. On a phone up and down stays with the page (touch-action: pan-y).
  const drag = useRef<{ x: number; y: number; at: number; vx: number; vy: number; moved: boolean } | null>(null);
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, vx: 0, vy: 0, moved: false };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // Let go of outside the stage before it was being dragged.
    if (!e.buttons) {
      drag.current = null;
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setMoved(true);
    }
    const dt = Math.max(1, e.timeStamp - d.at) / 1000;
    d.vx += (dx / dt - d.vx) * 0.5;
    d.vy += (dy / dt - d.vy) * 0.5;
    d.x = e.clientX;
    d.y = e.clientY;
    d.at = e.timeStamp;
    globe.current?.drag(dx, dy);
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      // Held still before letting go: it stays where it was put.
      const flick = e.timeStamp - d.at < 80;
      globe.current?.release(flick ? d.vx : 0, flick ? d.vy : 0);
    } else if (e.type === "pointerup") {
      globe.current?.bringUp(e.clientX, e.clientY);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!by) return;
    e.preventDefault();
    globe.current?.step(by[0], by[1]);
    setMoved(true);
  };

  return (
    <section
      id="top-students"
      ref={section}
      aria-label="أوائل الطلاب"
      // Over 0.9: the page's zoom on large screens (index.css) counts for screen heights too.
      className="relative mt-[5rem] h-[210svh] scroll-mt-[64px] md:h-[calc(210svh/0.9)]"
    >
      <div
        ref={stage}
        role="group"
        tabIndex={0}
        aria-label="صور الأوائل: اسحبها أو استخدم الأسهم"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKeyDown}
        className="sticky top-[64px] h-[calc(100svh-64px)] cursor-grab md:h-[calc(100svh/0.9-64px)] touch-pan-y select-none overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-aubergine/50 active:cursor-grabbing"
      >
        <div
          ref={host}
          aria-hidden
          className="absolute inset-0 [mask-image:linear-gradient(transparent,#000_7%,#000_93%,transparent)]"
        />
        <div ref={title} className="pointer-events-none relative pt-[clamp(1.5rem,5vh,3.5rem)]">
          <Heading />
        </div>
        <p
          aria-hidden
          className={`pointer-events-none absolute bottom-[8%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-pills bg-ink px-20 py-10 text-body-sm font-semibold text-on-ink shadow-pop transition-opacity duration-500 ${
            open && !moved ? "" : "opacity-0"
          }`}
        >
          اسحب الصور لترى الجميع
        </p>
      </div>
      <Names students={students} />
    </section>
  );
}

/** The globe is a picture: this is who is on it. */
function Names({ students }: { students: TopStudent[] }) {
  return (
    <ul className="sr-only">
      {students.map((s) => (
        <li key={s.id}>{s.name}</li>
      ))}
    </ul>
  );
}

/** Few students, no movement wanted, or a device that cannot draw the globe. */
function Row({ students }: { students: TopStudent[] }) {
  return (
    <section id="top-students" aria-label="أوائل الطلاب" className={`${WRAP} scroll-mt-[40px] px-16 pt-[7rem] sm:px-24`}>
      <Heading />
      <ul className="mt-32 flex flex-wrap justify-center gap-12 sm:gap-20">
        {students.map((s) => (
          <li key={s.id} className="relative w-[calc(50%-6px)] overflow-hidden rounded-[18px] bg-fog sm:w-[13rem]">
            <img
              src={topStudentPhotoUrl(s)}
              alt=""
              width={512}
              height={512}
              loading="lazy"
              decoding="async"
              className="block aspect-square w-full object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-12 pb-12 pt-32 text-center text-body-sm font-semibold text-white [overflow-wrap:anywhere]">
              {s.name}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { appear, draw, gsap, MOTION_OK, PEN, PenMark, penTimeline, useGSAP, Words, write } from "../motion";
import { WRAP } from "./shared";
import { TEAM_ARCH, teamPhotoUrl, useTeam, type TeamMember } from "./teamApi";

/* The team stands in a row of arches, the same arch as the teacher's photo in
   the hero. Scrolling to the row spreads it out from the middle; dragging,
   the arrows or the small faces under it bring someone else to the front,
   where the gold line is drawn round them and their name is written. */

/** Nothing to show (or the server is away): no section. */
export function Team() {
  const team = useTeam().data;
  if (!team?.length) return null;
  // Another list = another row: positions and refs start over.
  return <Arcade key={team.map((m) => m.id).join()} people={team} />;
}

/** From three people up the row is endless, so there is always someone on both sides. */
const endless = (n: number) => n > 2;

/** How many places person `i` stands from the front, the short way round. */
function away(i: number, pos: number, n: number) {
  const d = i - pos;
  if (!endless(n)) return d;
  const m = ((d % n) + n) % n;
  return m > n / 2 ? m - n : m;
}

/** Distance from the middle, in arch widths: neighbours close in as they recede. */
const spreadOf = (d: number) => Math.sign(d) * (0.86 * Math.abs(d) - 0.08 * d * d);

function Arcade({ people }: { people: TeamMember[] }) {
  const n = people.length;
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const arches = useRef<(HTMLDivElement | null)[]>([]);
  const faces = useRef<HTMLDivElement>(null);
  const [front, setFront] = useState(0);
  /** `pos`: who is in front (between two people while moving). `open`: 0 = all
   *  behind the one in front, 1 = the row is spread out. */
  const row = useRef({ pos: 0, open: 1 });

  function paint() {
    const { pos, open } = row.current;
    const reach = Math.min(n / 2, 3.4);
    arches.current.forEach((el, i) => {
      if (!el) return;
      const d = away(i, pos, n);
      const far = Math.abs(d);
      // Two people stand side by side; the row only ever changes who is lit.
      const x = n === 2 ? (i - 0.5) * 1.12 : spreadOf(d);
      const seen = endless(n) ? gsap.utils.clamp(0, 1, (reach - far) / 0.4) : 1;
      el.style.visibility = seen ? "visible" : "hidden";
      el.style.opacity = String(seen);
      el.style.zIndex = String(100 - Math.round(far * 10));
      // RTL: the next person stands on the left.
      el.style.transform = `translateX(${-x * open * 100}%) scale(${1 - 0.15 * Math.min(far, 4)})`;
      el.style.setProperty("--veil", String(Math.min(0.6, far * 0.32)));
      el.style.setProperty("--line", String(1.02 * Math.min(1, far * 1.6)));
    });
    const now = ((Math.round(pos) % n) + n) % n;
    setFront((f) => (f === now ? f : now));
  }

  /** Brings the row to `to` (a place in the endless row, not an index). */
  function settle(to: number) {
    const target = endless(n) ? to : gsap.utils.clamp(0, n - 1, to);
    const still = !window.matchMedia(MOTION_OK).matches;
    gsap.to(row.current, {
      pos: target,
      duration: still ? 0 : 0.7,
      ease: "power3.out",
      overwrite: "auto",
      onUpdate: paint,
      onComplete: paint,
    });
  }
  const step = (by: number) => settle(Math.round(row.current.pos) + by);
  const bringUp = (i: number) => settle(Math.round(row.current.pos) + Math.round(away(i, Math.round(row.current.pos), n)));

  useGSAP(
    () => {
      paint();
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const heading = root.current!.querySelector("h2");
        const tl = penTimeline({ trigger: heading });
        write(tl, heading!.querySelectorAll("[data-word]"), 0);
        draw(tl, heading!.querySelectorAll("[data-pen]"), ">-0.1");

        // The row opens as the visitor scrolls to it, and is fully open by the
        // time all of it is on the screen. Measured on every scroll, never kept:
        // the page above gets longer or shorter as it loads.
        const el = stage.current!;
        let last = -1;
        const follow = () => {
          const { top, height } = el.getBoundingClientRect();
          const from = window.innerHeight * 0.95;
          const to = Math.min(window.innerHeight - height, from - 80);
          const at = gsap.utils.clamp(0, 1, (from - top) / (from - to));
          if (at === last) return;
          last = at;
          gsap.to(row.current, {
            open: 1 - (1 - at) ** 2,
            duration: 0.3,
            ease: "power2.out",
            overwrite: "auto",
            onUpdate: paint,
          });
        };
        row.current.open = 0;
        paint();
        follow();
        const ro = new ResizeObserver(follow);
        ro.observe(document.body);
        window.addEventListener("scroll", follow, { passive: true });
        window.addEventListener("resize", follow);
        return () => {
          ro.disconnect();
          window.removeEventListener("scroll", follow);
          window.removeEventListener("resize", follow);
          gsap.killTweensOf(row.current, "open");
          row.current.open = 1;
          paint();
        };
      });
    },
    { scope: root },
  );

  // Whoever comes to the front has their name written and underlined.
  const first = useRef(true);
  useGSAP(
    () => {
      if (first.current) {
        first.current = false;
        return;
      }
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const panel = root.current!.querySelector(`[data-person="${front}"]`)!;
        const tl = penTimeline();
        write(tl, panel.querySelectorAll("[data-word]"), 0, { duration: 0.7, stagger: 0.16 });
        draw(tl, panel.querySelectorAll("[data-pen]"), ">-0.2");
        appear(tl, panel.querySelectorAll("[data-about]"), 0.3, { y: 8 });
      });
    },
    { scope: root, dependencies: [front], revertOnUpdate: true },
  );

  // Sideways wheel and trackpad: the row follows, then rests on someone.
  useEffect(() => {
    const el = stage.current!;
    if (n < 2) return;
    let rest = 0;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      move(-e.deltaX / reachOfOne());
      window.clearTimeout(rest);
      rest = window.setTimeout(() => settle(Math.round(row.current.pos)), 140);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.clearTimeout(rest);
      el.removeEventListener("wheel", onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  /** Pixels between the person in front and the next one. */
  const reachOfOne = () => (arches.current[0]?.offsetWidth ?? 300) * spreadOf(1);
  function move(by: number) {
    gsap.killTweensOf(row.current, "pos");
    const to = row.current.pos + by;
    row.current.pos = endless(n) ? to : gsap.utils.clamp(-0.2, n - 0.8, to);
    paint();
  }

  // Drag and swipe. Up and down stays with the page (touch-action: pan-y).
  const drag = useRef<{ x: number; pos: number; at: number; speed: number; moved: boolean } | null>(null);
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (n < 2 || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { x: e.clientX, pos: row.current.pos, at: e.timeStamp, speed: 0, moved: false };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g) return;
    // Let go of outside the row, before it was being dragged: nothing is held any more.
    if (!e.buttons) {
      drag.current = null;
      return;
    }
    const dx = e.clientX - g.x;
    if (!g.moved) {
      if (Math.abs(dx) < 6) return;
      g.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const before = row.current.pos;
    move(g.pos + dx / reachOfOne() - before);
    g.speed = (row.current.pos - before) / Math.max(1, e.timeStamp - g.at);
    g.at = e.timeStamp;
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    drag.current = null;
    if (!g) return;
    if (g.moved) {
      // A flick carries on to the next one or two.
      const carry = e.timeStamp - g.at > 80 ? 0 : gsap.utils.clamp(-1.6, 1.6, g.speed * 220);
      settle(Math.round(row.current.pos + carry));
      return;
    }
    if (e.type !== "pointerup") return;
    const arch = (e.target as HTMLElement).closest<HTMLElement>("[data-arch]");
    if (arch) bringUp(Number(arch.dataset.arch));
  };

  // RTL: the left arrow goes to the next person.
  const onKeyDown = (e: KeyboardEvent) => {
    const by = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = (front + by + n) % n;
    bringUp(next);
    faces.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus({ preventScroll: true });
  };

  return (
    <section id="team" ref={root} aria-label="فريق العمل" className="scroll-mt-[-24px] pt-[7rem]">
      <div className="relative isolate overflow-hidden">
        <h2 className="px-16 text-center text-subheading font-extrabold text-strong sm:text-heading">
          <Words text="الفريق اللي" />{" "}
          <PenMark kind="underline">
            <Words text="معاك" className="text-brand" />
          </PenMark>
        </h2>

        {/* For the eyes and for dragging; the faces below carry the names and the keyboard. */}
        <div
          ref={stage}
          aria-hidden
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className={`relative isolate mx-auto mt-32 grid touch-pan-y select-none justify-center pt-12 [--arch:min(62vw,19rem)] md:[--arch:clamp(18rem,42vh,25rem)] ${
            n > 1 ? "cursor-grab active:cursor-grabbing" : ""
          } ${n === 2 ? "max-sm:[--arch:42vw]" : ""}`}
        >
          {/* One straight line they all stand on, fading out at both ends. */}
          <span className="pointer-events-none absolute bottom-0 left-1/2 z-[200] h-[2px] w-[min(100%,90rem)] -translate-x-1/2 bg-[linear-gradient(to_right,transparent,var(--color-gold)_20%,var(--color-gold)_80%,transparent)]" />
          {people.map((m, i) => (
            <div
              key={m.id}
              data-arch={i}
              ref={(el) => {
                arches.current[i] = el;
              }}
              className="relative col-start-1 row-start-1 w-(--arch) origin-bottom px-12 pt-12 will-change-transform"
            >
              <svg
                viewBox="0 0 400 500"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 size-full overflow-visible"
              >
                <path
                  {...PEN}
                  d="M398.5 500 V198.5 A198.5 198.5 0 0 0 1.5 198.5 V500"
                  fill="none"
                  stroke="var(--color-gold)"
                  strokeWidth="3"
                  style={{ strokeDashoffset: "var(--line)" }}
                />
              </svg>
              <div className="relative overflow-hidden bg-canvas" style={{ borderRadius: TEAM_ARCH }}>
                <img
                  src={teamPhotoUrl(m.id, m.photo_version)}
                  alt=""
                  width={720}
                  height={900}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="block aspect-[4/5] w-full object-cover"
                />
                {/* Those further back fade into the page. */}
                <span className="absolute inset-0 bg-canvas" style={{ opacity: "var(--veil)" }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={`${WRAP} relative isolate px-16 pt-24 sm:px-24`}>
        {/* Keeps the page's faint calligraphy out from behind the words. */}
        <div
          aria-hidden
          className="absolute inset-y-0 left-1/2 -z-10 w-[min(100%,64rem)] -translate-x-1/2 bg-canvas [mask-image:linear-gradient(to_right,transparent,#000_18%,#000_82%,transparent),linear-gradient(to_top,transparent,#000_25%)] [mask-composite:intersect]"
        />
        {/* Everyone's words share one place, so the page never changes height. */}
        <div className="mx-auto grid max-w-[40rem]">
          {people.map((m, i) => (
            <div
              key={m.id}
              data-person={i}
              role={n > 1 ? "tabpanel" : undefined}
              id={`${uid}-panel-${i}`}
              aria-labelledby={n > 1 ? `${uid}-tab-${i}` : undefined}
              className={`col-start-1 row-start-1 min-w-0 text-center [overflow-wrap:anywhere] ${i === front ? "" : "invisible"}`}
            >
              <h3 className="text-[1.75rem] font-extrabold leading-snug text-strong sm:text-[2.25rem]">
                <PenMark kind="underline">
                  <Words text={m.name} />
                </PenMark>
              </h3>
              {m.job && (
                <p data-about className="mt-16 text-body font-bold text-brand">
                  {m.job}
                </p>
              )}
              <p
                data-about
                className={`whitespace-pre-line text-pretty text-body leading-[1.9] text-charcoal ${m.job ? "mt-8" : "mt-20"}`}
              >
                {m.bio}
              </p>
            </div>
          ))}
        </div>

        {n > 1 && (
          <div className="mt-32 flex items-center justify-center gap-8 sm:gap-16">
            <StepButton label="الشخص السابق" onClick={() => step(-1)} disabled={!endless(n) && front === 0}>
              <ChevronRight className="size-[22px]" />
            </StepButton>
            <div
              ref={faces}
              role="tablist"
              aria-label="فريق العمل"
              onKeyDown={onKeyDown}
              className="flex flex-wrap justify-center gap-x-8 gap-y-12 sm:gap-x-12"
            >
              {people.map((m, i) => (
                <Face
                  key={m.id}
                  person={m}
                  on={i === front}
                  id={`${uid}-tab-${i}`}
                  panel={`${uid}-panel-${i}`}
                  onPick={() => bringUp(i)}
                />
              ))}
            </div>
            <StepButton label="الشخص التالي" onClick={() => step(1)} disabled={!endless(n) && front === n - 1}>
              <ChevronLeft className="size-[22px]" />
            </StepButton>
          </div>
        )}
      </div>
    </section>
  );
}

/** Everyone at once, small: the pen circles whoever is in front. */
function Face({
  person,
  on,
  id,
  panel,
  onPick,
}: {
  person: TeamMember;
  on: boolean;
  id: string;
  panel: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      id={id}
      aria-selected={on}
      aria-controls={panel}
      aria-label={person.name}
      title={person.name}
      tabIndex={on ? 0 : -1}
      onClick={onPick}
      className="group relative size-[40px] rounded-pills bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 focus-visible:ring-offset-4 focus-visible:ring-offset-canvas min-[390px]:size-[46px] sm:size-[60px]"
    >
      <img
        src={teamPhotoUrl(person.id, person.photo_version)}
        alt=""
        loading="lazy"
        decoding="async"
        className={`size-full rounded-pills object-cover object-top transition duration-300 ${
          on ? "" : "opacity-60 group-hover:opacity-100"
        }`}
      />
      <svg aria-hidden viewBox="0 0 168 168" className="pointer-events-none absolute -inset-[7px] overflow-visible">
        <path
          {...PEN}
          d="M128 20 C92 0 34 12 14 58 C-4 104 30 156 84 160 C136 162 168 118 160 72 C154 36 118 8 74 12"
          fill="none"
          stroke="var(--color-gold)"
          strokeWidth="7"
          strokeLinecap="round"
          className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
          style={{ strokeDashoffset: on ? 0 : 1.02 }}
        />
      </svg>
    </button>
  );
}

function StepButton({ label, ...rest }: { label: string } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex size-[36px] shrink-0 items-center justify-center rounded-pills border border-fog bg-pure-white text-brand sm:size-[44px] hover:border-accent-line hover:bg-purple-haze focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 disabled:cursor-default disabled:opacity-40"
      {...rest}
    />
  );
}

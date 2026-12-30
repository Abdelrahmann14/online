import { useRef } from "react";
import { BookOpen, GraduationCap } from "@/components/icons";
import { site } from "@/config/site";
import { formatCourses } from "@/lib/format";
import type { StageGroup } from "@/lib/grades";
import { appear, draw, gsap, MOTION_OK, penTimeline, PEN, PenMark, useGSAP, Words } from "../motion";
import { useStages, type StageRow } from "./overview";
import { WRAP } from "./shared";

/* "Who is this for?" hub: the teacher's mark in the middle, one card per real
   stage (from the super admin's grades) on either side, joined by
   hand-drawn arrows. Cards alternate brand / gold so neighbours read apart, and
   stand out from the page: dark on the light one, light on the dark one. */

type Tone = "brand" | "gold";
const TONE: Record<
  Tone,
  { icon: string; accent: string; dot: string; Icon: typeof BookOpen }
> = {
  brand: {
    icon: "bg-purple-haze text-brand ring-1 ring-accent-line",
    accent: "text-brand",
    dot: "bg-brand",
    Icon: BookOpen,
  },
  gold: {
    icon: "bg-gold-soft text-gold-fg ring-1 ring-gold/40",
    accent: "text-gold-fg",
    dot: "bg-gold",
    Icon: GraduationCap,
  },
};

export function Stages() {
  const groups = useStages().filter((g) => g.items.length > 0);
  const cards = groups.map((g, i) => ({
    ...g,
    tone: (i % 2 === 0 ? "brand" : "gold") as Tone,
    index: i,
  }));
  // RTL: the first grid column is on the right, so even cards sit right of the hub.
  const right = cards.filter((c) => c.index % 2 === 0);
  const left = cards.filter((c) => c.index % 2 === 1);
  const ref = useRef<HTMLElement>(null);
  const cardsKey = cards.map((c) => c.stage ?? "-").join("|");

  // The pen circles the teacher, draws an arrow to each stage, and the cards
  // fade in where the arrows land. Re-runs once the real stages load.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add({ motion: MOTION_OK, wide: "(min-width: 768px)" }, (ctx) => {
        const { motion, wide } = ctx.conditions as { motion: boolean; wide: boolean };
        if (!motion) return;
        const box = gsap.utils.selector(ref)(wide ? "[data-hub-wide]" : "[data-hub-narrow]")[0];
        if (!box) return;
        const $ = (sel: string) => box.querySelectorAll(sel);
        const tl = penTimeline({ trigger: box });
        tl.from($("[data-hub-face]"), { opacity: 0, duration: 0.6, ease: "power2.out" }, 0);
        draw(tl, $("[data-hub] [data-pen]"), 0.1, { duration: 1 });
        draw(tl, $("[data-arrow-line]"), 0.4, { duration: 0.5 });
        draw(tl, $("[data-arrow-head]"), 0.85, { duration: 0.25 });
        appear(tl, $("[data-stage-card]"), 0.3, { stagger: 0.12 });
        tl.from(
          $("[data-stage-card] [data-rule]"),
          { scaleX: 0, duration: 0.6, ease: "power2.inOut", stagger: 0.08 },
          0.5,
        );
      });
    },
    { scope: ref, dependencies: [cardsKey], revertOnUpdate: true },
  );

  return (
    <section id="stages" ref={ref} className={`scroll-mt-[40px] ${WRAP} px-16 pt-[6rem] sm:px-24`}>
      <div data-heading className="text-center">
        <h2 className="text-subheading font-extrabold text-strong sm:text-heading">
          <Words text="المنصة دي" />{" "}
          <span className="ms-[0.75em] inline-block">
            <PenMark kind="circle">
              <Words text="لمين؟" className="text-brand" />
            </PenMark>
          </span>
        </h2>
        <p
          data-sub
          className="mx-auto mt-24 max-w-md text-balance text-body-sm text-mid-gray"
        >
          اختار الصف بعد ما تسجل الدخول، وهتلاقي كل الكورسات والمحاضرات بتاعتك.
        </p>
      </div>

      {/* Desktop: cards | arrow | hub | arrow | cards */}
      <div
        data-hub-wide
        className="mt-40 hidden items-center gap-8 md:grid md:grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)]"
      >
        <CardColumn cards={right} side="right" />
        {right.length > 0 ? (
          <FlowArrow toward="right" />
        ) : (
          <span />
        )}
        <Hub />
        {left.length > 0 ? (
          <FlowArrow toward="left" />
        ) : (
          <span />
        )}
        <CardColumn cards={left} side="left" />
      </div>

      {/* Phones / small tablets: hub on top, a pen line down to the stacked cards. */}
      <div
        data-hub-narrow
        className="mt-32 flex flex-col items-center md:hidden"
      >
        <Hub />
        <svg aria-hidden viewBox="0 0 20 48" className="my-8 h-[48px] w-[20px] overflow-visible">
          <path {...PEN} data-arrow-line d="M10 2 C6 16 14 28 10 44" {...STROKE} stroke="var(--color-gold)" />
          <path {...PEN} data-arrow-head d="M3 37 L10 45 L17 36" {...STROKE} stroke="var(--color-gold)" />
        </svg>
        <div className="flex w-full max-w-md flex-col gap-16">
          {cards.map((c) => (
            <StageCard key={c.stage ?? "-"} {...c} />
          ))}
        </div>
      </div>
    </section>
  );
}

const STROKE = { fill: "none", strokeWidth: 2.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function CardColumn({
  cards,
  side,
}: {
  cards: (StageGroup<StageRow> & { tone: Tone; index: number })[];
  side: "left" | "right";
}) {
  return (
    <div className="flex flex-col gap-16">
      {cards.map((c) => (
        <StageCard key={c.stage ?? "-"} {...c} side={side} />
      ))}
    </div>
  );
}

/** Center: the teacher's face (empty until `site.hubImage` is set), circled by
 *  hand: the pen goes round and overshoots its own start. */
function Hub() {
  return (
    <div data-hub className="relative flex size-[168px] shrink-0 items-center justify-center">
      <svg aria-hidden viewBox="0 0 168 168" className="absolute inset-0 size-full overflow-visible">
        <path
          {...PEN}
          d="M128 20 C92 0 34 12 14 58 C-4 104 30 156 84 160 C136 162 168 118 160 72 C154 36 118 8 74 12"
          {...STROKE}
          strokeWidth={3}
          stroke="var(--color-gold)"
        />
      </svg>
      <div
        data-hub-face
        className="relative flex size-[124px] items-center justify-center overflow-hidden rounded-pills bg-pure-white shadow-card ring-1 ring-fog"
      >
        {site.hubImage && <img src={site.hubImage} alt={site.name} className="size-full object-contain p-[6px]" />}
      </div>
    </div>
  );
}

/** Hand-drawn arrow from the hub to the cards, in the circle's gold. */
function FlowArrow({ toward }: { toward: "left" | "right" }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 120 40"
      className={`w-[3.5rem] shrink-0 overflow-visible lg:w-[7.5rem] xl:w-[9rem] ${toward === "left" ? "-scale-x-100" : ""}`}
    >
      {/* Drawn pointing right (away from a hub on its left); mirrored for the left side. */}
      <path {...PEN} data-arrow-line d="M8 25 C34 6 74 4 108 20" {...STROKE} stroke="var(--color-gold)" />
      <path {...PEN} data-arrow-head d="M97 10 L110 21 L95 28" {...STROKE} stroke="var(--color-gold)" />
    </svg>
  );
}

function StageCard({
  stage,
  items,
  tone,
  side,
}: {
  stage: string | null;
  items: StageRow[];
  tone: Tone;
  side?: "left" | "right";
}) {
  const t = TONE[tone];
  const words = (stage ?? "الصفوف الدراسية").trim().split(/\s+/);
  const head = words.length > 1 ? words.slice(0, -1).join(" ") + " " : "";
  return (
    <div data-stage-card data-side={side}>
        <article className="counter-theme group rounded-[24px] border border-fog bg-pure-white p-24 shadow-card transition duration-300 hover:-translate-y-[3px] hover:border-accent-line">
          <div className="flex items-center gap-16">
            <span
              className={`flex size-[56px] shrink-0 items-center justify-center rounded-cards transition duration-300 group-hover:scale-105 ${t.icon}`}
            >
              <t.Icon className="size-[28px]" />
            </span>
            <h3 className="text-[1.35rem] font-extrabold leading-snug text-strong">
              {head}
              <span className={t.accent}>{words[words.length - 1]}</span>
            </h3>
          </div>
          <ul className="mt-16">
            {items.map((g, i) => (
              <li key={g.label} className="relative flex min-h-[52px] items-center gap-12 text-body font-semibold text-strong">
                {i > 0 && <span aria-hidden data-rule className="absolute inset-x-0 top-0 h-px origin-right bg-fog" />}
                <span aria-hidden className={`size-[8px] shrink-0 rounded-pills ${t.dot}`} />
                <span className="flex-1">{g.label}</span>
                {g.courses.length > 0 && (
                  <span className="text-caption font-normal text-mid-gray">
                    {formatCourses(g.courses.length)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </article>
    </div>
  );
}

import { useRef } from "react";
import { CalendarDays, ExternalLink, MapPin } from "@/components/icons";
import { formatDays } from "@/lib/schedule";
import { appear, draw, gsap, MOTION_OK, PenMark, penTimeline, useGSAP, Words, write } from "../motion";
import { centerPhotoUrl, useCenters, type Center } from "./centersApi";
import { WRAP } from "./shared";

/* Where the teacher is found: each center's picture with a gold map pin standing
   in a notch of its lower edge. The whole of it opens the place on Google Maps. */

/** Nothing to show (or the server is away): no section. */
export function Centers() {
  const centers = useCenters().data;
  return centers?.length ? <Places centers={centers} /> : null;
}

/** Full rows wherever the number allows it. */
const cardWidth = (n: number) =>
  n === 1
    ? "w-full max-w-[34rem]"
    : n === 2
      ? "w-full max-w-[34rem] sm:w-[calc(50%-12px)]"
      : `w-full max-w-[34rem] sm:w-[calc(50%-12px)] lg:w-[calc(33.33%-16px)] ${n === 4 || n > 6 ? "xl:w-[calc(25%-18px)]" : ""}`;

function Places({ centers }: { centers: Center[] }) {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const $ = (sel: string) => root.current!.querySelectorAll(sel);
        const tl = penTimeline({ trigger: $("h2")[0] });
        write(tl, $("h2 [data-word]"), 0);
        draw(tl, $("h2 [data-pen]"), ">-0.1");
        // Each pin comes down on its place as the picture arrives.
        $("[data-center]").forEach((el) => {
          const card = penTimeline({ trigger: el });
          appear(card, el, 0, { y: 0 });
          card.from(el.querySelector("[data-pin]"), { y: -40, opacity: 0, duration: 0.9, ease: "power3.in" }, 0.3);
        });
      });
    },
    { scope: root },
  );

  return (
    <section id="centers" ref={root} aria-label="السناتر" className={`${WRAP} scroll-mt-[40px] px-16 pt-[7rem] sm:px-24`}>
      <h2 className="text-center text-heading-sm font-extrabold text-strong sm:text-heading">
        <Words text="تلاقي المستر" />{" "}
        <span className="ms-[0.5em] inline-block">
          <PenMark kind="circle">
            <Words text="فين؟" className="text-brand" />
          </PenMark>
        </span>
      </h2>
      <ul className="mt-40 flex flex-wrap justify-center gap-x-24 gap-y-40 sm:gap-y-48">
        {centers.map((c) => (
          <li key={c.id} data-center className={cardWidth(centers.length)}>
            <Place center={c} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const NOTCH = "radial-gradient(circle 38px at 50% 100%, transparent 97%, #000)";

function Place({ center: c }: { center: Center }) {
  const days = [...new Set(c.times.flatMap((t) => t.days))].sort((a, b) => a - b);
  return (
    <a
      href={c.map_url}
      target="_blank"
      rel="noopener noreferrer"
      className="group block rounded-[24px] text-center [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 focus-visible:ring-offset-8 focus-visible:ring-offset-canvas"
    >
      <span className="relative block">
        <span
          className="block aspect-[16/10] overflow-hidden rounded-[24px] bg-fog sm:aspect-[4/3]"
          style={{ maskImage: NOTCH, WebkitMaskImage: NOTCH }}
        >
          {c.photo_version != null ? (
            <img
              src={centerPhotoUrl(c.id, c.photo_version)}
              alt=""
              width={1200}
              height={900}
              loading="lazy"
              decoding="async"
              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <StreetMap seed={c.id} />
          )}
        </span>
        <span data-pin className="absolute inset-x-0 -bottom-[28px] flex justify-center">
          <span className="flex size-[56px] items-center justify-center rounded-full bg-gold text-ink transition-transform duration-300 group-hover:-translate-y-[6px]">
            <MapPin className="size-[26px]" aria-hidden />
          </span>
        </span>
      </span>

      <span className="mt-40 block text-subheading font-extrabold leading-snug text-strong">{c.name}</span>
      <span className="mx-auto mt-6 block max-w-[24rem] text-pretty text-body leading-relaxed text-charcoal">{c.address}</span>
      {days.length > 0 && (
        <span className="mt-10 inline-flex items-center gap-6 text-body-sm font-semibold text-mid-gray">
          <CalendarDays className="size-[16px] shrink-0 text-brand" aria-hidden />
          {formatDays(days)}
        </span>
      )}
      <span className="mt-12 flex justify-center">
        <span className="inline-flex min-h-[44px] items-center gap-8 rounded-buttons px-12 text-body-sm font-semibold text-brand underline decoration-brand/40 underline-offset-[6px] group-hover:decoration-brand">
          افتح المكان على خرائط جوجل
          <ExternalLink className="size-[16px] shrink-0" aria-hidden />
        </span>
      </span>
    </a>
  );
}

/** A center without a photo: a drawn street map, turned differently for each. */
function StreetMap({ seed }: { seed: string }) {
  const n = [...seed].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return (
    <svg aria-hidden viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="size-full bg-ink">
      <g transform={`rotate(${n % 360} 200 150) translate(${(n >> 9) % 60} ${(n >> 5) % 60})`} fill="none">
        <g stroke="#fff" strokeOpacity="0.09" strokeWidth="9">
          {[-220, -140, -70, 10, 80, 170, 240, 330, 420, 500].map((x) => (
            <path key={x} d={`M${x} -260 L${x + 46} 560`} />
          ))}
          {[-190, -120, -30, 40, 130, 210, 280, 370, 460].map((y) => (
            <path key={y} d={`M-260 ${y} L660 ${y - 38}`} />
          ))}
        </g>
        <path d="M-260 60 C-60 40 90 120 210 150 S480 240 660 210" stroke="var(--color-aubergine)" strokeWidth="26" />
        <path d="M120 -260 C160 -60 190 60 208 150 S250 400 300 560" stroke="var(--color-gold)" strokeOpacity="0.75" strokeWidth="7" />
      </g>
    </svg>
  );
}

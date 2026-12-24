import { useEffect, useRef, useState } from "react";
import { site } from "@/config/site";
import { appear, draw, gsap, MOTION_OK, penTimeline, PEN, PenMark, useGSAP, Words, write } from "../motion";
import { Harakat } from "./Harakat";
import { useAudience, usePublicOverview } from "./overview";
import { AccountButton, LoginButton, WRAP } from "./shared";

/** The arch: a half ellipse on straight sides. */
const ARCH = "50% 50% 0 0 / 45% 45% 0 0";

/** Text on the start side, the teacher's photo in an arch on the other. The
 *  photo stands on the bottom edge of this section. */
export function Hero() {
  const audience = useAudience();
  const ref = useRef<HTMLElement>(null);
  const intro = useRef<gsap.core.Timeline | null>(null);
  const ready = useRef(false);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(ref);

        // Intro, once: the arch is drawn around the photo while the slogan is
        // written beside it, then the pen underlines its last word.
        const tl = penTimeline({ paused: true });
        intro.current = tl;
        tl.from(q("[data-hero-arch]"), { opacity: 0, duration: 0.8, ease: "power2.out" }, 0);
        draw(tl, q("[data-hero-line]"), 0, { duration: 1.7 });
        appear(tl, q("[data-hero-eyebrow]"), 0.1);
        write(tl, q("h1 [data-word]"), 0.25, { stagger: 0.24 });
        draw(tl, q("h1 [data-pen]"), ">-0.05", { duration: 0.6 });
        appear(tl, q("[data-hero-cta] > *"), 0.6, { stagger: 0.08 });
        tl.from(q("[data-mark]"), { opacity: 0, duration: 0.8, ease: "power2.out", stagger: 0.05 }, 0.2);
        if (ready.current) tl.play();

        return () => {
          intro.current = null;
        };
      });
    },
    { scope: ref },
  );

  // Ready = the Arabic font is in and the grades answered (or 1.2s passed).
  // Two frames later the intro plays, on a main thread that is free again.
  const settled = !usePublicOverview().isPending;
  const [fontsIn, setFontsIn] = useState(false);
  const [late, setLate] = useState(false);
  useEffect(() => {
    let live = true;
    const done = () => {
      if (live) setFontsIn(true);
    };
    if (document.fonts) document.fonts.load('800 1em "Noto Kufi Arabic"', "ع").then(done, done);
    else done();
    const t = window.setTimeout(() => setLate(true), 1200);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, []);
  useEffect(() => {
    if (!((fontsIn && settled) || late) || ready.current) return;
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => {
        ready.current = true;
        intro.current?.play();
      });
    });
    return () => cancelAnimationFrame(id);
  }, [fontsIn, settled, late]);

  return (
    <section ref={ref} className="wave-bottom landing-dusk relative isolate overflow-hidden text-on-ink">
      <Harakat />
      <div
        className={`${WRAP} grid items-end gap-x-20 gap-y-40 px-16 pt-40 sm:px-24 lg:grid-cols-[1fr_minmax(0,44rem)] lg:pt-0 xl:gap-x-48`}
      >
        <div className="flex flex-col lg:self-center">
          <p data-hero-eyebrow className="text-body-sm font-bold text-gold sm:text-body">
            منصة {site.subject}{" "}
            {/* Own line on phones: one line in either font, so no late wrap. */}
            <span className="block sm:inline">{audience}</span>
          </p>
          {/* Fixed lines (no wrapping): the same height in the fallback font
              and in Noto Kufi, so the hero doesn't grow when the font loads. */}
          <h1 className="mt-16 text-[clamp(1.8rem,9.7vw,3.4rem)] font-extrabold leading-[1.35] text-white sm:text-[4rem] lg:text-[3.6rem] xl:text-[4.6rem] xl:leading-[1.3]">
            <span className="block whitespace-nowrap">
              <Words text="لوحدك هتوصل" />
            </span>
            <span className="block whitespace-nowrap text-gold">
              <Words text="بس مع بعض" />{" "}
              <PenMark kind="underline">
                <Words text="أسرع" />
              </PenMark>
            </span>
          </h1>
          <div data-hero-cta className="mt-32 flex flex-wrap gap-12">
            <AccountButton />
            <LoginButton />
          </div>
        </div>

        {/* On the outer edge, level with the header's button. */}
        <div className="relative mx-auto w-full max-w-[38rem] px-12 pt-12 lg:me-0 lg:mt-[clamp(4rem,9vh,6rem)] lg:max-w-[clamp(34rem,42vw,44rem)]">
          {/* Same outline as the photo's arch, 12px out; drawn from the right foot. */}
          <svg
            aria-hidden
            viewBox="0 0 608 540"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
          >
            <path
              {...PEN}
              data-hero-line
              d="M606.5 540 V243 A302.5 241.5 0 0 0 1.5 243 V540"
              fill="none"
              stroke="var(--color-gold)"
              strokeWidth="3"
            />
          </svg>
          <div data-hero-arch className="overflow-hidden" style={{ borderRadius: ARCH }}>
            <img
              src={site.heroImage}
              alt={`مدرس ${site.subject}`}
              width={1220}
              height={1102}
              fetchPriority="high"
              className="block h-auto w-full"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

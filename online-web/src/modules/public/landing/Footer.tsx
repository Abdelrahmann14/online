import { useRef, type CSSProperties } from "react";
import toast from "react-hot-toast";
import { site } from "@/config/site";
import { appear, draw, gsap, MOTION_OK, penTimeline, PenMark, useGSAP, Words, write } from "../motion";
import { FooterWave } from "./FooterWave";
import { WRAP } from "./shared";

// Brand glyphs (simple-icons shapes). Green and blue are allowed here only, and
// only while the icon is pointed at (user's rule).
const LINKS = [
  {
    key: "youtube",
    name: "يوتيوب",
    color: "#ff0000",
    glyph: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
  },
  {
    key: "facebook",
    name: "فيسبوك",
    color: "#0866ff",
    glyph: "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z",
  },
  {
    key: "whatsapp",
    name: "واتساب",
    color: "#25d366",
    glyph: "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z",
  },
] as const;

/** One centred line: the invitation, and the three links right beside it. */
export function Footer() {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(ref);
        const tl = penTimeline({ trigger: ref.current });
        write(tl, q("[data-word]"), 0);
        draw(tl, q("[data-pen]"), ">-0.1");
        appear(tl, q("[data-link]"), 0.4, { stagger: 0.1 });
      });
    },
    { scope: ref },
  );

  return (
    <footer ref={ref} className="relative z-10 bg-ink text-white">
      <FooterWave />
      <div className={`${WRAP} flex flex-col items-center px-16 pb-24 pt-[4rem] sm:px-24`}>
        <div className="flex flex-col items-center gap-x-32 gap-y-24 sm:flex-row">
          <h2 className="text-subheading font-extrabold leading-snug sm:text-heading-sm">
            <Words text="تابعنا" />{" "}
            <PenMark kind="underline">
              <Words text="وتواصل معنا" className="text-gold" />
            </PenMark>
          </h2>
          <ul className="flex gap-12">
            {LINKS.map(({ key, ...l }) => (
              <li key={key} data-link>
                <SocialLink {...l} href={site.social[key]} />
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-40 text-caption text-white/60">
          منصة {site.subject} © <span className="font-numeric">{new Date().getFullYear()}</span>
        </p>
      </div>
    </footer>
  );
}

function SocialLink({ name, color, glyph, href }: { name: string; color: string; glyph: string; href: string | null }) {
  const props = {
    "aria-label": name,
    title: name,
    style: { "--brand": color } as CSSProperties,
    className:
      "flex size-[52px] items-center justify-center rounded-[16px] bg-white/10 text-white transition duration-200 hover:-translate-y-[2px] hover:bg-[var(--brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
  };
  const icon = (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-[24px]" aria-hidden>
      <path d={glyph} />
    </svg>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
      {icon}
    </a>
  ) : (
    <button type="button" onClick={() => toast("سيُضاف الرابط قريبًا")} {...props}>
      {icon}
    </button>
  );
}

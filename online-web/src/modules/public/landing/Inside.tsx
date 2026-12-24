import { useEffect, useRef, useState, type ReactNode } from "react";
import { BarChart3, Bell, FileQuestion, Video } from "@/components/icons";
import { countUp, gsap, MOTION_OK, PenMark, PenTick, useGSAP, Words } from "../motion";
import { BellPreview, ExamPreview, LecturePreview, StatsPreview } from "./previews";
import { WRAP } from "./shared";

type Feature = { key: string; icon: typeof Video; title: string; points: string[]; preview: ReactNode };

const FEATURES: Feature[] = [
  {
    key: "lectures",
    icon: Video,
    title: "شرح بالفيديو، وملفات المحاضرة معك",
    points: [
      "تشاهد الفيديوهات بالترتيب الذي يناسبك.",
      "إن كان في المحاضرة امتحان، فما بعده يفتح بعد أن تؤدي الامتحان.",
      "تنزّل ملفات المحاضرة وتذاكر منها في أي وقت.",
    ],
    preview: <LecturePreview />,
  },
  {
    key: "exams",
    icon: FileQuestion,
    title: "امتحان بوقت محدد، ودرجتك محسوبة تلقائيًا",
    points: [
      "أسئلة اختيار من متعدد مع مؤقّت ظاهر طوال الامتحان.",
      "إرسال تلقائي عند انتهاء الوقت حتى لا تضيع إجاباتك.",
      "النتيجة تظهر بعد التسليم مباشرة أو في الموعد الذي يحدده المدرس.",
    ],
    preview: <ExamPreview />,
  },
  {
    key: "stats",
    icon: BarChart3,
    title: "درجاتك ومحاولاتك في صفحة واحدة",
    points: [
      "سجل بكل محاولة: الدرجة والحالة والتاريخ.",
      "متوسط درجاتك وعدد الفيديوهات والامتحانات التي أنهيتها.",
    ],
    preview: <StatsPreview />,
  },
  {
    key: "bell",
    icon: Bell,
    title: "اسأل تحت الفيديو، وكل جديد يصلك",
    points: [
      "تكتب سؤالك تحت أي فيديو، ويرد المدرس عليك.",
      "جرس الإشعارات ينبّهك بكل كورس أو محاضرة أو عرض جديد في صفّك.",
    ],
    preview: <BellPreview />,
  },
];

/** Wide screens: the texts scroll past a stage that stays in place and shows
 *  the screen being described. Phones: each text is followed by its screen. */
export function Inside() {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);

  // The active text is the one crossing the middle of the stage.
  useEffect(() => {
    const rows = list.current?.children;
    if (!rows || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
      },
      { rootMargin: "-45% 0px -54% 0px" },
    );
    for (const r of rows) io.observe(r);
    return () => io.disconnect();
  }, []);

  return (
    <section id="inside" className={`${WRAP} scroll-mt-[80px] px-16 pt-[7rem] sm:px-24`}>
      <div data-heading className="max-w-[44rem]">
        <h2 className="text-balance text-[2rem] font-extrabold leading-[1.35] text-strong sm:text-heading sm:leading-[1.3]">
          <Words text="كل ما تحتاجه للمذاكرة" /> <PenMark kind="highlight">
            <Words text="في مكان واحد" className="text-brand" />
          </PenMark>
        </h2>
      </div>

      <div className="mt-40 grid gap-x-[5rem] lg:grid-cols-[1fr_1.1fr]">
        <ol ref={list} className="flex flex-col gap-[4.5rem] lg:gap-0">
          {FEATURES.map((f, i) => (
            <li
              key={f.key}
              data-index={i}
              data-feature
              className="flex flex-col justify-center lg:min-h-[34rem]"
            >
              <div data-feature-text>
                <span
                  data-feature-icon
                  className={`flex size-[56px] items-center justify-center rounded-cards ${
                    active === i ? "bg-aubergine text-white" : "bg-aubergine text-white lg:bg-purple-haze lg:text-brand"
                  }`}
                >
                  <f.icon className="size-[26px]" />
                </span>
                <h3
                  className={`mt-20 text-balance text-[1.5rem] font-extrabold leading-[1.45] sm:text-[1.9rem] ${
                    active === i ? "text-strong" : "text-strong lg:text-mid-gray"
                  }`}
                >
                  {f.title}
                </h3>
                <ul className="mt-20 flex flex-col gap-12">
                  {f.points.map((p) => (
                    <li key={p} data-point className="flex items-start gap-12 text-body leading-[1.75] text-charcoal">
                      <PenTick className="mt-[6px] size-[16px] shrink-0" />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div data-inline-frame className="landing-dusk mt-24 rounded-[24px] p-12 sm:p-32 lg:hidden">
                {f.preview}
              </div>
            </li>
          ))}
        </ol>

        <div className="hidden lg:block">
          <Stage active={active} />
        </div>
      </div>
    </section>
  );
}

function Stage({ active }: { active: number }) {
  const ref = useRef<HTMLDivElement>(null);

  // Each time a screen comes forward its rows fade in and its numbers count.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const layer = ref.current?.querySelector(`[data-layer="${active}"]`);
        if (!layer) return;
        const items = layer.querySelectorAll("[data-item]");
        if (items.length)
          gsap.from(items, { opacity: 0, duration: 0.3, ease: "power2.out", stagger: 0.05, delay: 0.08 });
        const undo = [...layer.querySelectorAll<HTMLElement>("[data-count]")].map((el) => countUp(el));
        return () => undo.forEach((f) => f());
      });
    },
    { scope: ref, dependencies: [active], revertOnUpdate: true },
  );

  return (
    <div
      ref={ref}
      data-stage
      aria-hidden
      className="landing-dusk sticky top-[calc(50vh/0.9-15rem)] isolate h-[34rem] overflow-hidden rounded-[32px]"
    >
      {FEATURES.map((f, i) => (
        <div
          key={f.key}
          data-layer={i}
          inert
          className={`absolute inset-0 flex items-center justify-center px-40 transition-opacity duration-300 ease-out ${
            i === active ? "opacity-100" : "opacity-0"
          }`}
        >
          <div className="w-full max-w-[30rem]">{f.preview}</div>
        </div>
      ))}
    </div>
  );
}

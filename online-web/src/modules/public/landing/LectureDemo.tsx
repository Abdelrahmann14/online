import { memo, useEffect, useRef, type ReactNode } from "react";
import { Check, Download, FileQuestion, FileText, Lock, MousePointer2, NotebookPen, Pause, Play, Video } from "@/components/icons";
import { asset } from "@/lib/asset";
import { gsap, MOTION_OK, useGSAP } from "../motion";

const NOTE = "الفاعل دايمًا مرفوع: كتبَ الطالبُ الدرسَ";
const LENGTH = 24 * 60 + 10;
/** Where the video stands once the student has moved it. */
const SEEN = 0.52;
const clock = (p: number) => {
  const s = Math.round(p * LENGTH);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The real lecture page, used by a student in front of the visitor: plays the
 * video and moves it, writes a note, takes the exam, downloads the files. The
 * four steps loop while the screen is in view, and `onStep` tells the
 * text beside it which one is playing.
 *
 * It is authored in its final state, which is also what reduced motion shows;
 * the timeline rewinds it first.
 */
export const LectureDemo = memo(function LectureDemo({ onStep }: { onStep: (step: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  /** Everything that loops here. */
  const loops = useRef<gsap.core.Animation[]>([]);
  const seen = useRef(false);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const root = ref.current!;
        const $ = <T extends Element = HTMLElement>(name: string) => root.querySelector<T>(`[data-d="${name}"]`)!;
        const typed = $("typed");
        const time = $("time");
        const wasTyped = typed.textContent;

        const video = { p: 0 };
        const paint = () => {
          $("bar").style.width = `${video.p * 100}%`;
          $("knob").style.left = `${video.p * 100}%`;
          time.textContent = clock(video.p);
        };
        const writing = { n: 0 };

        // The pointer is placed in % of the screen, so any zoom or size works.
        const at = (name: string, dx = 0.5) => {
          const place = () => {
            const box = root.getBoundingClientRect();
            const r = $(name).getBoundingClientRect();
            return [((r.left + r.width * dx - box.left) / box.width) * 100, ((r.top + r.height / 2 - box.top) / box.height) * 100];
          };
          return { left: () => `${place()[0]}%`, top: () => `${place()[1]}%` };
        };

        const t = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 1.6, repeatRefresh: true });
        const go = (name: string, pos?: gsap.Position, dx?: number) => t.to($("hand"), { ...at(name, dx), duration: 0.7, ease: "power2.inOut" }, pos);
        const click = () => t.to($("hand"), { scale: 0.8, duration: 0.1, yoyo: true, repeat: 1 });
        const swap = (off: string, onName: string, pos?: gsap.Position) =>
          t.to($(off), { autoAlpha: 0, duration: 0.2 }, pos).to($(onName), { autoAlpha: 1, duration: 0.25 }, "<0.1");

        // Rewind.
        t.call(() => onStep(0))
          .set([$("line1"), $("line2")], { clipPath: "inset(-20% 0% -20% 100%)" })
          .set([$("note"), $("exam"), $("exam-done"), $("held-open"), $("file-done"), $("mine-done"), $("pause")], { autoAlpha: 0 })
          .set([$("big-play"), $("exam-start"), $("held-lock"), $("file-get"), $("mine-get"), $("play")], { autoAlpha: 1 })
          .set($("mine"), { opacity: 0.45 })
          .set($("choice"), { "--on": 0 })
          .set($("hand"), { autoAlpha: 0, left: "62%", top: "92%", scale: 1 })
          .call(() => {
            video.p = 0;
            paint();
            typed.textContent = wasTyped;
            typed.style.opacity = "0.6";
          });

        // 1. Watch: press play, then drag the video forward.
        t.to($("hand"), { autoAlpha: 1, duration: 0.3 }, 0.3);
        go("big-play");
        click();
        t.to($("big-play"), { autoAlpha: 0, duration: 0.25 })
          .set($("play"), { autoAlpha: 0 })
          .set($("pause"), { autoAlpha: 1 })
          .to(video, { p: 0.14, duration: 1.6, ease: "none", onUpdate: paint }, "<")
          .to($("line1"), { clipPath: "inset(-20% 0% -20% 0%)", duration: 1.1, ease: "power1.inOut" }, "<0.2");
        go("knob", "-=0.5");
        t.addLabel("drag")
          .to(video, { p: SEEN, duration: 1, ease: "power1.inOut", onUpdate: paint }, "drag")
          // Follows the knob: the same share of the track, on the same line.
          .to(
            $("hand"),
            {
              left: () => {
                const box = root.getBoundingClientRect();
                const r = $("track").getBoundingClientRect();
                return `${((r.left + r.width * SEEN - box.left) / box.width) * 100}%`;
              },
              duration: 1,
              ease: "power1.inOut",
            },
            "drag",
          )
          .to($("line2"), { clipPath: "inset(-20% 0% -20% 0%)", duration: 1, ease: "power1.inOut" }, "-=0.2");

        // 2. Write it down.
        t.call(() => onStep(1));
        go("typed", undefined, 0.8);
        click();
        t.call(() => {
          typed.textContent = "";
          typed.style.opacity = "1";
          writing.n = 0;
        }).to(writing, {
          n: NOTE.length,
          duration: 2,
          ease: "none",
          onUpdate: () => void (typed.textContent = NOTE.slice(0, Math.round(writing.n))),
        });
        go("save", "-=0.4");
        click();
        t.call(() => {
          typed.textContent = wasTyped;
          typed.style.opacity = "0.6";
        })
          .fromTo($("note"), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.35 })
          .to($("mine"), { opacity: 1, duration: 0.3 }, "<");

        // 3. The exam: done, and what waits for it opens.
        t.call(() => onStep(2), undefined, "+=0.5");
        go("exam-start");
        click();
        t.fromTo($("exam"), { autoAlpha: 0, scale: 0.96 }, { autoAlpha: 1, scale: 1, duration: 0.3 });
        go("choice", undefined, 0.7);
        click();
        t.set($("choice"), { "--on": 1 }).to($("exam"), { autoAlpha: 0, duration: 0.3 }, "+=0.9");
        swap("exam-start", "exam-done");
        swap("held-lock", "held-open", "+=0.2");

        // 4. Take the files home.
        t.call(() => onStep(3), undefined, "+=0.5");
        go("file-get");
        click();
        swap("file-get", "file-done");
        go("mine-get");
        click();
        swap("mine-get", "mine-done");
        t.to($("hand"), { autoAlpha: 0, duration: 0.3 }, "+=0.3");

        // Alive, not a still: the teacher moves a little while the lesson runs.
        const sway = gsap.to($("teacher"), { y: -3, rotation: 0.6, transformOrigin: "50% 100%", duration: 2.2, ease: "sine.inOut", yoyo: true, repeat: -1, paused: true });
        loops.current = [t, sway];
        if (seen.current) loops.current.forEach((a) => a.play());
        return () => {
          loops.current = [];
          typed.textContent = wasTyped;
          typed.style.opacity = "";
          video.p = SEEN;
          paint();
        };
      });
    },
    { scope: ref },
  );

  // Runs only while it is really looked at.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        seen.current = e.isIntersecting;
        loops.current.forEach((a) => (e.isIntersecting ? a.play() : a.pause()));
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      seen.current = false;
      loops.current.forEach((a) => a.pause(0));
    };
  }, []);

  return (
    <div className="@container w-full lg:max-xl:[zoom:0.66]">
      <div ref={ref} className="relative overflow-hidden rounded-[20px] border border-fog bg-canvas p-12 text-start shadow-pop">
        <div className="grid gap-12 @[36rem]:grid-cols-[minmax(0,1fr)_14.5rem]">
          <div className="flex min-w-0 flex-col gap-10">
            <Player />
            <Notes />
          </div>
          <Contents />
        </div>
        <span data-d="hand" className="pointer-events-none invisible absolute z-20 -ms-[3px] -mt-[3px] text-white opacity-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" style={{ left: "62%", top: "92%" }}>
          <MousePointer2 className="size-[26px] fill-[#1d1c1d]" strokeWidth={1.5} />
        </span>
      </div>
    </div>
  );
});

function Player() {
  return (
    <div className="relative aspect-video overflow-hidden rounded-[14px] bg-[#1b0a22] text-white">
      {/* The lesson: a board, and the teacher in front of it. */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_24%_55%,#8a3ea3,transparent_58%)]" />
      <div className="absolute right-[4%] top-[9%] w-[44%] rounded-[12px] border-2 border-[#ecb22e]/70 px-[4%] py-[3%]">
        <p className="text-[clamp(11px,3.1cqi,17px)] font-extrabold text-[#ecb22e]">الفاعل</p>
        <p data-d="line1" className="mt-6 text-[clamp(10px,2.7cqi,15px)] font-bold leading-relaxed">
          كتبَ <span className="rounded-[4px] bg-[#ecb22e] px-4 text-[#1d1c1d]">الطالبُ</span> الدرسَ
        </p>
        <p data-d="line2" className="mt-4 text-[clamp(9px,2.3cqi,13px)] text-white/80">
          علامة رفعه الضمة
        </p>
      </div>
      <img data-d="teacher" src={asset("teacher-portrait-sm.webp")} alt="" loading="lazy" className="absolute bottom-0 left-[1%] h-[84%] w-auto max-w-none" />

      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-12 pb-8 pt-24" dir="ltr">
        <div data-d="track" className="relative h-[4px] rounded-full bg-white/30">
          <span data-d="bar" className="absolute inset-y-0 left-0 rounded-full bg-aubergine" style={{ width: `${SEEN * 100}%` }} />
          <span
            data-d="knob"
            className="absolute top-1/2 size-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_3px_rgba(138,62,163,0.6)]"
            style={{ left: `${SEEN * 100}%` }}
          />
        </div>
        <div className="mt-8 flex items-center gap-10">
          <Stack>
            <Play data-d="play" className="invisible size-[14px] fill-current opacity-0" />
            <Pause data-d="pause" className="size-[14px] fill-current" />
          </Stack>
          <span className="font-numeric text-eyebrow tabular-nums">
            <span data-d="time">{clock(SEEN)}</span> <span className="text-white/50">/ {clock(1)}</span>
          </span>
        </div>
      </div>

      <span data-d="big-play" className="invisible absolute inset-0 m-auto flex size-[56px] items-center justify-center rounded-full bg-white/95 text-[#1d1c1d] opacity-0 shadow-pop">
        <Play className="ms-[3px] size-[24px] fill-current" />
      </span>

      {/* The exam, over the video. */}
      <div data-d="exam" className="invisible absolute inset-0 flex flex-col justify-center gap-6 bg-pure-white px-[7%] text-strong opacity-0">
        <p className="mb-4 text-body-sm font-semibold">أين الفاعل في: كتبَ الطالبُ الدرسَ؟</p>
        {["كتبَ", "الطالبُ", "الدرسَ"].map((c, i) => (
          <p
            key={c}
            data-d={i === 1 ? "choice" : undefined}
            className="relative overflow-hidden rounded-[10px] border border-fog px-12 py-6 text-caption font-semibold [--on:0]"
          >
            {i === 1 && <span aria-hidden className="absolute inset-0 rounded-[9px] border-2 border-aubergine bg-aubergine/20 opacity-[var(--on)]" />}
            <span className="relative">{c}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

function Notes() {
  return (
    <div className="rounded-[14px] border border-fog bg-pure-white p-12">
      <p className="flex items-center gap-6 text-eyebrow font-semibold text-strong">
        <NotebookPen className="size-[14px] text-brand" />
        ملاحظاتي
      </p>
      <p data-d="note" className="mt-8 flex items-center gap-8 text-eyebrow text-strong">
        <bdi dir="ltr" className="shrink-0 rounded-pills bg-purple-haze px-8 py-[2px] font-numeric text-eyebrow font-semibold text-brand">
          {clock(SEEN)}
        </bdi>
        <span className="min-w-0 truncate">{NOTE}</span>
      </p>
      <div className="mt-8 flex items-center gap-8 rounded-[10px] border border-fog bg-canvas py-4 pe-4 ps-10">
        <span data-d="typed" className="min-h-[18px] min-w-0 flex-1 truncate text-eyebrow leading-[18px] text-strong opacity-60">
          اكتب ملاحظة جديدة
        </span>
        <span data-d="save" className="shrink-0 rounded-[8px] bg-aubergine px-10 py-4 text-eyebrow font-semibold text-white">
          إضافة
        </span>
      </div>
    </div>
  );
}

const DONE = "inline-flex items-center gap-4 rounded-badges bg-success-soft px-8 py-4 text-eyebrow font-semibold text-success-fg";
const ACT = "inline-flex items-center gap-4 rounded-[8px] bg-aubergine px-8 py-4 text-eyebrow font-semibold text-white";

function Contents() {
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <p className="px-4 text-caption font-semibold text-strong">محتوى المحاضرة</p>
      <Row icon={Video} name="مقدمة المحاضرة">
        <Done>مكتمل</Done>
      </Row>
      <Row icon={Video} name="الفاعل وعلامات رفعه" now>
        <Play className="size-[14px] fill-current text-brand" />
      </Row>
      <Row icon={FileQuestion} name="امتحان على الفاعل">
        <Stack>
          <span data-d="exam-start" className={`${ACT} invisible opacity-0`}>
            ابدأ
          </span>
          <span data-d="exam-done">
            <Done>
              <bdi className="font-numeric">90%</bdi>
            </Done>
          </span>
        </Stack>
      </Row>
      <Row icon={Video} name="تدريبات بعد الامتحان">
        <Stack>
          <Lock data-d="held-lock" className="invisible size-[14px] text-steel opacity-0" />
          <span data-d="held-open" className={ACT}>
            تشغيل
          </span>
        </Stack>
      </Row>
      <p className="mt-4 px-4 text-caption font-semibold text-strong">ملفات المحاضرة</p>
      <Row icon={FileText} name="ملخص المحاضرة" file>
        <Get name="file" />
      </Row>
      <div data-d="mine">
        <Row icon={NotebookPen} name="ملخصك إنت" file>
          <Get name="mine" />
        </Row>
      </div>
    </div>
  );
}

function Row({ icon: Icon, name, now = false, file = false, children }: { icon: typeof Video; name: string; now?: boolean; file?: boolean; children: ReactNode }) {
  return (
    <div className={`flex min-h-[44px] items-center gap-8 rounded-[12px] border bg-pure-white px-8 py-6 ${now ? "border-brand" : file ? "border-dashed border-fog" : "border-fog"}`}>
      <span className="flex size-[28px] shrink-0 items-center justify-center rounded-[9px] bg-purple-haze text-brand">
        <Icon className="size-[14px]" />
      </span>
      <span className="min-w-0 flex-1 text-eyebrow font-semibold leading-snug text-strong">{name}</span>
      {children}
    </div>
  );
}

/** Two states in one place; the timeline shows one of them. */
function Stack({ children }: { children: ReactNode }) {
  return <span className="grid shrink-0 place-items-center justify-items-end [&>*]:[grid-area:1/1]">{children}</span>;
}

function Done({ children }: { children: ReactNode }) {
  return (
    <span className={DONE}>
      <Check className="size-[12px]" />
      {children}
    </span>
  );
}

function Get({ name }: { name: "file" | "mine" }) {
  return (
    <Stack>
      <span data-d={`${name}-get`} className="invisible inline-flex items-center gap-4 text-eyebrow font-semibold text-brand opacity-0">
        <Download className="size-[13px]" />
        تنزيل
      </span>
      <span data-d={`${name}-done`}>
        <Done>نزل</Done>
      </span>
    </Stack>
  );
}

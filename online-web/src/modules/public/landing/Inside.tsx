import { useState } from "react";
import { PenMark, Words } from "../motion";
import { LectureDemo } from "./LectureDemo";
import { WRAP } from "./shared";

/** The lecture page, step by step. Everyday Egyptian on purpose (user's pick):
 *  the demo beside it acts out the same four steps, in this order. */
const STEPS = [
  { title: "اتفرج على المحاضرة", text: "شغّل ووقّف ورجّع لأي حتة، على راحتك." },
  { title: "لخّصها بطريقتك", text: "اكتب ملخصك وإنت بتتفرج، وكل ملاحظة محفوظة بدقيقتها." },
  { title: "اختبر نفسك", text: "امتحان على المحاضرة تتأكد بيه إنك فهمت بجد." },
  { title: "نزّل وذاكر", text: "ملفات المحاضرة، ومعاها الملخص اللي إنت كاتبه بإيدك." },
];

/** The four steps beside the lecture page itself, in use. Phones: the text,
 *  then the screen under it. */
export function Inside() {
  /** The step the lecture demo is acting out. */
  const [step, setStep] = useState(0);

  return (
    <section id="inside" className={`${WRAP} scroll-mt-[40px] px-16 pt-[7rem] sm:px-24`}>
      <div className="grid items-center gap-x-[5rem] gap-y-24 lg:grid-cols-[1fr_1.1fr]">
        <div data-feature>
          <div data-heading>
            <h2 className="text-balance text-[2rem] font-extrabold leading-[1.35] text-strong sm:text-heading sm:leading-[1.3]">
              <Words text="كل اللي هتحتاجه" />{" "}
              <PenMark kind="highlight">
                <Words text="في مكان واحد" className="text-brand" />
              </PenMark>
            </h2>
          </div>
          <Steps current={step} />
        </div>
        <div
          data-stage
          aria-hidden
          inert
          className="landing-dusk flex min-w-0 items-center justify-center rounded-[24px] p-12 sm:p-32 lg:rounded-[32px] lg:px-16 lg:py-32 xl:min-h-[34rem] xl:px-24"
        >
          <div className="w-full lg:max-w-[52rem]">
            <LectureDemo onStep={setStep} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** Numbered, because the order is the way a student really uses the page. */
function Steps({ current }: { current: number }) {
  return (
    <ol className="mt-24 flex flex-col gap-20">
      {STEPS.map((st, i) => (
        <li key={st.title} data-point className="flex items-start gap-16">
          <span
            className={`flex size-[40px] shrink-0 items-center justify-center rounded-full font-numeric text-body font-extrabold transition-colors duration-300 ${
              current === i ? "bg-gold text-ink" : "bg-purple-haze text-brand"
            }`}
          >
            {i + 1}
          </span>
          <div className="min-w-0">
            <p className="text-[1.15rem] font-extrabold leading-snug text-strong">{st.title}</p>
            <p className="mt-4 text-body leading-[1.75] text-charcoal">{st.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { CircleCheck, Tag, Ticket } from "@/components/icons";
import { site } from "@/config/site";
import { PEN, PenMark, Words } from "../motion";
import { WRAP } from "./shared";

const KINDS = [
  { icon: Ticket, name: "كود الصف", what: "يفتح محاضرة واحدة تختارها أنت من محاضرات صفّك." },
  { icon: Tag, name: "كود العرض", what: "يفتح كل محاضرات العرض مرة واحدة." },
];

/** Codes, shown as the printed card the student holds in their hand. */
export function CodeBand() {
  const { user } = useAuth();
  return (
    <section id="code" className={`${WRAP} scroll-mt-[80px] px-16 pt-[7rem] sm:px-24`}>
      <div
        data-band
        className="grid items-center gap-40 overflow-hidden rounded-[32px] bg-pure-white px-20 py-40 sm:px-48 lg:grid-cols-[1.1fr_1fr] lg:gap-[5rem] lg:py-[4.5rem] xl:px-[5rem]"
      >
        <div>
          <div data-heading>
            <h2 className="text-balance text-[2rem] font-extrabold leading-[1.35] text-strong sm:text-heading sm:leading-[1.3]">
              <span className="block">
                <PenMark kind="underline">
                  <Words text="لديك كود؟" className="text-brand" />
                </PenMark>
              </span>
              <span className="mt-10 block">
                <Words text="فعّله ويفتح المحتوى فورًا" />
              </span>
            </h2>
          </div>
          <dl className="mt-24 flex flex-col gap-20">
            {KINDS.map((k) => (
              <div key={k.name} data-kind className="flex items-start gap-16">
                <span className="flex size-[44px] shrink-0 items-center justify-center rounded-[14px] bg-gold-soft text-gold-fg">
                  <k.icon className="size-[22px]" />
                </span>
                <div>
                  <dt className="text-body font-bold text-strong">{k.name}</dt>
                  <dd className="mt-4 text-body leading-[1.7] text-charcoal">{k.what}</dd>
                </div>
              </div>
            ))}
          </dl>
          <Link
            to={user ? "/user/redeem" : "/login"}
            className="mt-32 inline-flex min-h-[52px] items-center gap-10 rounded-buttons bg-aubergine px-24 text-body font-bold text-white hover:bg-plum-shadow"
          >
            <Ticket className="size-[20px]" />
            {user ? "تفعيل كود" : "سجّل الدخول لتفعيل الكود"}
          </Link>
        </div>

        <figure data-band-card className="mx-auto w-full max-w-[30rem]">
          <div className="code-ticket rotate-[-3deg] bg-gold text-ink">
            <div className="flex items-center justify-between gap-16 px-32 pb-24 pt-24">
              <p className="text-[1.25rem] font-extrabold leading-snug">
                {site.subject}
                <span className="block text-body-sm font-semibold">كود محاضرة</span>
              </p>
              {site.hubImage && <img src={site.hubImage} alt="" className="size-[72px] object-contain" loading="lazy" />}
            </div>
            <div aria-hidden className="mx-24 border-t-2 border-dashed border-ink/45" />
            <div className="px-32 pb-32 pt-24">
              <div
                dir="ltr"
                data-code-ring
                className="relative rounded-[14px] bg-white px-8 py-16 text-center font-numeric text-[1.35rem] font-extrabold tracking-[0.18em] text-ink sm:text-[1.6rem]"
              >
                <span data-code className="inline-block">
                  A7K29QXM4T
                </span>
                <svg
                  aria-hidden
                  viewBox="0 0 300 70"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-x-[4%] inset-y-[6%] h-[88%] w-[92%] overflow-visible"
                >
                  <path
                    {...PEN}
                    d="M262 12 C180 -2 40 2 14 32 C-6 62 110 70 190 66 C280 62 306 40 282 20 C264 6 190 2 130 8"
                    fill="none"
                    stroke="#8a3ea3"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>
          </div>
          <figcaption
            data-ok
            className="relative mx-auto -mt-12 flex w-fit items-center gap-8 rounded-pills bg-aubergine px-20 py-12 text-body-sm font-bold text-white shadow-pop"
          >
            <CircleCheck className="size-[18px]" />
            تم تفعيل الكود
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

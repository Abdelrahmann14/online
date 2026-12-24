import type { ReactNode } from "react";
import { ChevronDown } from "@/components/icons";
import { site } from "@/config/site";
import { PenMark, Words } from "../motion";
import { WRAP } from "./shared";

const FAQ: { id?: string; q: string; a: ReactNode }[] = [
  {
    id: "account",
    q: "كيف أحصل على حساب؟",
    a: (
      <>
        من زر «إنشاء حساب»: اكتب اسمك وبريدك وكلمة مرور، ثم صفّك ورقم موبايلك.
        تدخل إلى حسابك مباشرة بعد التسجيل.
        {site.contact?.phone && (
          <>
            {" "}
            للتواصل:{" "}
            <bdi dir="ltr" className="font-numeric font-bold text-strong">
              {site.contact.phone}
            </bdi>
          </>
        )}
        {site.contact?.note && <> {site.contact.note}</>}
      </>
    ),
  },
  {
    q: "هل توجد محاضرات مجانية؟",
    a: "نعم. تفتح المحاضرة المجانية من صفحة الكورس مباشرة دون كود، أما المحاضرة المدفوعة فتفتح بكود.",
  },
  {
    q: "ماذا يفتح الكود؟",
    a: "كود الصف يفتح محاضرة مدفوعة واحدة تختارها أنت من محاضرات صفّك، وكود العرض يفتح كل محاضرات العرض مرة واحدة. كل كود يُستخدم مرة واحدة.",
  },
  {
    q: "هل أشاهد الفيديوهات بترتيب معيّن؟",
    a: "لا. تشاهد فيديوهات المحاضرة بالترتيب الذي يناسبك. وإن كان في المحاضرة امتحان، فكل ما بعده يفتح بعد أن تؤدي الامتحان.",
  },
  {
    q: "هل عدد مرات مشاهدة الفيديو محدود؟",
    a: "قد يحدّد المدرس عددًا أقصى لمشاهدات بعض الفيديوهات، ويظهر لك عدّاد المشاهدات أثناء التشغيل.",
  },
  {
    q: "كم مرة أستطيع دخول الامتحان؟",
    a: "لكل امتحان عدد محاولات يحدده المدرس. قبل البدء ترى المدة ونسبة النجاح والمحاولات المتبقية. والنتيجة تظهر بعد التسليم مباشرة أو في الموعد الذي يحدده المدرس.",
  },
  {
    q: "كيف أعرف أن هناك جديدًا؟",
    a: "جرس الإشعارات في حسابك يخبرك بكل جديد في صفّك: كورس أو محاضرة أو عرض، وأي فيديو أو امتحان أو ملف يُضاف إلى محاضراتك، وردّ المدرس على أسئلتك.",
  },
];

/** Heading stays beside the list on wide screens; questions are plain rows. */
export function Faq() {
  return (
    <section
      id="faq"
      className={`${WRAP} grid scroll-mt-[80px] items-start gap-x-48 gap-y-24 px-16 pb-[5rem] pt-[7rem] sm:px-24 lg:grid-cols-[1fr_1.9fr]`}
    >
      <div data-heading className="lg:sticky lg:top-[7rem]">
        <h2 className="text-balance text-[2rem] font-extrabold leading-[1.35] text-strong sm:text-heading sm:leading-[1.3]">
          <Words text="أسئلة شائعة" /> <PenMark kind="highlight">
            <Words text="قبل أن تبدأ" className="text-brand" />
          </PenMark>
        </h2>
      </div>
      <div data-faq className="relative">
        <span aria-hidden data-rule className="absolute inset-x-0 top-0 h-px origin-right bg-steel/40" />
        {FAQ.map((f, i) => (
          <div key={f.q} className="relative">
          <details id={f.id} open={i === 0} className="faq-row group relative scroll-mt-[90px]">
            <summary className="flex min-h-[72px] cursor-pointer list-none items-center justify-between gap-16 py-16 text-body font-bold text-strong hover:text-brand sm:text-[1.1rem] [&::-webkit-details-marker]:hidden">
              {f.q}
              <span className="flex size-[36px] shrink-0 items-center justify-center rounded-pills bg-purple-haze text-brand">
                <ChevronDown className="size-[18px] transition-transform duration-300 group-open:rotate-180" />
              </span>
            </summary>
            <p className="max-w-[44rem] pb-24 text-body leading-[1.9] text-charcoal">{f.a}</p>
          </details>
            <span aria-hidden data-rule className="absolute inset-x-0 bottom-0 h-px origin-right bg-steel/40" />
          </div>
        ))}
      </div>
    </section>
  );
}

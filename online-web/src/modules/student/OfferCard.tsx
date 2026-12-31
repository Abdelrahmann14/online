import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, Layers } from "@/components/icons";
import { formatLectures, formatNumber } from "@/lib/format";
import { offerImageUrl, type CatalogOffer } from "./catalog";
import { CourseCover } from "./CourseCard";

const SHOWN = 5;
/** Same money style as the course cards: "100 جنيه". */
const egp = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} جنيه`;
const COVER_CHIP = "rounded-pills bg-ink/70 px-10 py-4 text-eyebrow font-semibold text-white backdrop-blur-sm";

/**
 * Offer card, built like the course card (cover, name, «فهرس» with dotted
 * leaders, price footer) but read like a receipt: each lecture with its own
 * price, then what they cost one by one against what the offer costs.
 * Lectures the student already has are ticked instead of priced.
 */
export function OfferCard({ offer }: { offer: CatalogOffer }) {
  const [all, setAll] = useState(false);
  const listId = useId();
  const lectures = all ? offer.lectures : offer.lectures.slice(0, SHOWN);
  const hidden = offer.lectures.length - SHOWN;
  const pay = offer.final_price ?? offer.price;
  const discount = offer.discount && offer.discount > 0 ? offer.discount : null;
  // Only what the code would open for THIS student counts: comparing with the
  // price of lectures they already have would promise a saving that isn't there.
  const missingValue = offer.lectures.reduce((sum, l) => (l.owned ? sum : sum + l.price), 0);
  const saving = missingValue - pay;
  const ownsAll = offer.owned_count >= offer.lecture_count;

  return (
    <article className="flex h-full flex-col rounded-[24px] border border-fog bg-pure-white p-12 shadow-card transition duration-200 hover:border-accent-line hover:shadow-pop">
      <div className="relative overflow-hidden rounded-[18px]">
        <CourseCover src={offerImageUrl(offer.id, offer.image_version)} name={offer.name} className="aspect-[4/3] w-full" />
        <div className="absolute inset-x-12 top-12 flex items-start justify-between gap-8">
          {offer.grade_label ? <span className={COVER_CHIP}>{offer.grade_label}</span> : <span />}
          <span className={`${COVER_CHIP} inline-flex items-center gap-4`}>
            <Layers className="size-[12px]" aria-hidden />
            عرض · {formatLectures(offer.lecture_count)}
          </span>
        </div>
        {discount && (
          <span className="absolute bottom-12 start-12 rounded-pills bg-money-ink px-12 py-6 text-body-sm font-semibold text-ink shadow-subtle-2">
            خصم <bdi className="font-numeric">{egp(discount)}</bdi>
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col px-8 pt-20">
        <h2 className="line-clamp-2 text-subheading font-bold leading-snug text-strong">{offer.name}</h2>
        {offer.brief?.trim() && <p className="mt-8 line-clamp-3 text-body leading-relaxed text-mid-gray">{offer.brief}</p>}

        <section aria-label="محاضرات العرض" className="mt-20 flex flex-1 flex-col">
          <p className="flex items-center gap-6 text-caption font-semibold text-mid-gray">
            <Layers className="size-[14px] shrink-0 text-brand" aria-hidden />
            محاضرات العرض
            {offer.owned_count > 0 && !ownsAll && (
              <span className="font-numeric">
                · لديك {formatNumber(offer.owned_count)} من {formatNumber(offer.lecture_count)}
              </span>
            )}
          </p>
          <ol id={listId} className="mt-12 flex flex-col gap-10">
            {lectures.map((l) => (
              <li key={l.id} className="flex items-center gap-8 text-body-sm">
                <span aria-hidden className="size-[6px] shrink-0 rounded-pills bg-brand/60" />
                <span className="min-w-0 flex-1 truncate">
                  <span className="text-charcoal">{l.name}</span>
                  <span className="text-caption text-mid-gray"> · {l.course_name}</span>
                </span>
                {l.owned ? (
                  <span className="inline-flex shrink-0 items-center gap-4 text-caption font-semibold text-brand">
                    <Check className="size-[12px]" aria-hidden />
                    لديك
                  </span>
                ) : (
                  <span className="shrink-0 font-numeric text-caption font-semibold text-mid-gray">{l.price > 0 ? egp(l.price) : "مجانية"}</span>
                )}
              </li>
            ))}
          </ol>
          {hidden > 0 && (
            <button
              type="button"
              aria-expanded={all}
              aria-controls={listId}
              onClick={() => setAll((v) => !v)}
              className="mt-10 self-start rounded-buttons px-6 py-[2px] text-caption font-semibold text-brand hover:bg-purple-haze"
            >
              {all ? (
                "اعرض أقل"
              ) : (
                <>
                  + <bdi className="font-numeric">{formatNumber(hidden)}</bdi> {hidden === 1 ? "محاضرة أخرى" : "محاضرات أخرى"}
                </>
              )}
            </button>
          )}
        </section>
      </div>

      <div className="mt-20 flex flex-col gap-12 rounded-[16px] bg-canvas p-16">
        {(saving > 0 || discount) && (
          <dl className="flex flex-col gap-6 border-b border-dashed border-fog pb-12 text-body-sm">
            {saving > 0 && (
              <div className="flex items-baseline justify-between gap-8 text-mid-gray">
                <dt>{offer.owned_count > 0 ? "سعر المحاضرات المتبقية منفردة" : "سعرها عند شرائها منفردة"}</dt>
                <dd>
                  <s className="font-numeric">{egp(missingValue)}</s>
                </dd>
              </div>
            )}
            {discount && (
              <>
                <div className="flex items-baseline justify-between gap-8 text-charcoal">
                  <dt>سعر العرض</dt>
                  <dd>
                    <s className="font-numeric">{egp(offer.price)}</s>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-8 font-semibold text-money">
                  <dt>خصم</dt>
                  <dd>
                    <bdi className="font-numeric">- {egp(discount)}</bdi>
                  </dd>
                </div>
              </>
            )}
          </dl>
        )}
        <div className="flex flex-wrap items-end justify-between gap-12">
          <div className="min-w-0 leading-none">
            <p className="flex items-baseline gap-4 text-money">
              <span className="font-numeric text-heading-sm font-bold">{pay.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span>
              <span className="text-caption font-semibold">جنيه</span>
            </p>
            <p className="mt-6 text-eyebrow text-mid-gray">
              {discount ? "سعر العرض بعد الخصم" : "سعر العرض"}
              {saving > 0 && (
                <>
                  {" "}
                  · <span className="font-semibold text-money">توفّر {egp(saving)}</span>
                </>
              )}
            </p>
          </div>
          {ownsAll ? (
            <span className="inline-flex shrink-0 items-center gap-6 rounded-pills bg-purple-haze px-16 py-10 text-body-sm font-semibold text-brand">
              <Check className="size-[16px]" aria-hidden />
              لديك جميع محاضراته
            </span>
          ) : (
            <Link
              to="/user/redeem"
              className="group inline-flex shrink-0 items-center justify-center gap-6 rounded-pills bg-aubergine px-20 py-10 text-body-sm font-semibold text-white shadow-subtle-2 transition hover:bg-plum-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40"
            >
              فعّل كود العرض
              <ChevronLeft className="size-[16px] transition group-hover:-translate-x-[2px]" aria-hidden />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

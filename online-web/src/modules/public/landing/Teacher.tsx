import { site } from "@/config/site";
import { WRAP } from "./shared";

/** Shown only once site.teacher is filled in. */
export function Teacher() {
  const t = site.teacher;
  if (!t) return null;
  return (
    <section className={`${WRAP} px-16 pt-[7rem] sm:px-24`}>
      <div className="reveal flex flex-col items-start gap-24 sm:flex-row sm:items-center">
        {t.photoUrl ? (
          <img src={t.photoUrl} alt={t.name} className="size-[112px] shrink-0 rounded-pills object-cover" loading="lazy" />
        ) : (
          <span className="flex size-[112px] shrink-0 items-center justify-center rounded-pills bg-gold text-heading-sm font-extrabold text-ink">
            {t.name[0]}
          </span>
        )}
        <div>
          <h2 className="text-subheading font-bold text-strong">{t.name}</h2>
          {t.title && <p className="mt-4 text-body text-brand">{t.title}</p>}
          {t.bio && <p className="mt-10 max-w-[40rem] text-body leading-[1.8] text-charcoal">{t.bio}</p>}
        </div>
      </div>
    </section>
  );
}

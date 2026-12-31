import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, Field, PageHeader, SearchInput } from "@/components/ui";
import { BookOpen, Check, CircleCheck, Layers, Ticket } from "@/components/icons";
import { errorMessage } from "@/lib/api";
import { formatCourses, formatLectures, formatMoney } from "@/lib/format";
import { buyLecture, checkCode, redeem, type BuyableLecture, type CheckResult } from "./redeemApi";

type Done = {
  lectureId?: string;
  lectureName?: string;
  offerName?: string | null;
  count: number;
  /** The lecture is open but the code was not needed: it can still be used. */
  unspent?: boolean;
};

/**
 * Redeem a code in two steps: check it (nothing is spent), then, for a grade
 * code, pick which lecture it opens. Only paid lectures of online courses the
 * student does not own yet are offered; free and center lectures never need one.
 */
export function RedeemPage() {
  // Arriving from a locked lecture (/user/redeem/:lectureId) → that lecture is preselected.
  const { lectureId } = useParams();
  // A code handed over by a link (e.g. the birthday gift) arrives in ?code=.
  const [params, setParams] = useSearchParams();
  const linked = params.get("code");
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<{ code: string; result: CheckResult } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["catalog"] });
    qc.invalidateQueries({ queryKey: ["stats"] });
    // The code may be the one in the birthday box, which then says it was used.
    qc.invalidateQueries({ queryKey: ["birthday-gift"] });
  };

  const legacy = useMutation({
    mutationFn: (c: string) => redeem(c),
    onSuccess: (r) => {
      refresh();
      // Coming from a locked lecture, the code may have opened other ones.
      const opened = r.lecture_ids ?? [];
      const target = opened.find((id) => id === lectureId) ?? (opened.length === 1 ? opened[0] : undefined);
      setDone({ lectureId: target, count: r.enrolled_lectures, offerName: r.offer_name });
    },
    onError: (e) => setError(errorMessage(e, "تعذّر تفعيل الكود")),
  });

  const check = useMutation({
    mutationFn: (c: string) => checkCode(c),
    onSuccess: (r, c) => {
      setError(null);
      if (r.target_type !== "grade") {
        // An offer code (or an older lecture code) opens its content straight away.
        legacy.mutate(c);
        return;
      }
      setChecked({ code: c, result: r });
      setPicked(r.lectures.some((l) => l.id === lectureId) ? lectureId! : null);
    },
    onError: (e) => setError(errorMessage(e, "تعذّر التحقق من الكود. حاول مرة أخرى")),
  });

  const buy = useMutation({
    mutationFn: (l: BuyableLecture) => buyLecture(l.id, checked!.code),
    onMutate: () => setError(null),
    onSuccess: (r, l) => {
      refresh();
      setDone({
        lectureId: l.id,
        lectureName: l.name,
        count: r.enrolled_lectures,
        unspent: r.enrolled_lectures === 0 || r.target_type === "free",
      });
    },
    onError: (e) => setError(errorMessage(e, "تعذّر فتح المحاضرة بالكود")),
  });

  const reset = () => {
    setCode("");
    setChecked(null);
    setPicked(null);
    setDone(null);
    setError(null);
  };

  const lectures = checked?.result.lectures ?? [];
  const groups = useMemo(() => {
    const m = new Map<string, { id: string; course: string; items: BuyableLecture[] }>();
    for (const l of lectures) {
      const g = m.get(l.course_id) ?? { id: l.course_id, course: l.course_name, items: [] };
      g.items.push(l);
      m.set(l.course_id, g);
    }
    return [...m.values()];
  }, [lectures]);
  const chosen = lectures.find((l) => l.id === picked) ?? null;
  const [find, setFind] = useState("");
  const shownGroups = useMemo(() => {
    const t = find.trim();
    if (!t) return groups;
    return groups
      .map((g) => (g.course.includes(t) ? g : { ...g, items: g.items.filter((l) => l.name.includes(t)) }))
      .filter((g) => g.items.length > 0);
  }, [groups, find]);

  // A code handed over by a link is checked straight away, also when this page
  // is already open (the gift box sits on it too). It leaves the address then,
  // so a refresh or the back button doesn't try a used code again.
  useEffect(() => {
    if (!linked) return;
    reset();
    setCode(linked.toUpperCase());
    check.mutate(linked.trim());
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked]);

  return (
    <div className={`mx-auto flex w-full flex-col gap-24 ${checked && !done ? "max-w-6xl" : "max-w-lg"}`}>
      <PageHeader
        back={lectureId ? { to: `/user/lectures/${lectureId}`, label: "المحاضرة" } : undefined}
        title="تفعيل كود"
      />

      {done ? (
        <Card className="flex flex-col items-center gap-12 py-32 text-center animate-scale-in">
          <span className="flex size-[56px] items-center justify-center rounded-pills bg-success-soft text-success-fg">
            <CircleCheck className="size-[28px]" />
          </span>
          <p className="text-body font-bold text-strong">{done.unspent ? "لم يتم استخدام الكود" : "تم تفعيل الكود"}</p>
          <p className="text-body-sm text-charcoal">
            {done.unspent ? (
              <>
                محاضرة <span className="font-semibold text-strong">«{done.lectureName}»</span> مفتوحة في حسابك دون الحاجة إلى الكود. احتفظ به
                لمحاضرة أخرى.
              </>
            ) : done.offerName ? (
              <>
                تم فتح عرض <span className="font-semibold text-strong">«{done.offerName}»</span>. أضيف إلى حسابك: {formatLectures(done.count)}.
              </>
            ) : done.lectureName ? (
              <>
                تمت إضافة محاضرة <span className="font-semibold text-strong">«{done.lectureName}»</span> إلى حسابك.
              </>
            ) : (
              <>أضيف إلى حسابك: {formatLectures(done.count)}.</>
            )}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-8">
            <Link
              to={done.lectureId ? `/user/lectures/${done.lectureId}` : "/user/my-lectures"}
              className="inline-flex items-center gap-8 rounded-buttons bg-aubergine px-20 py-10 text-body-sm font-semibold text-white shadow-subtle-2 hover:bg-plum-shadow"
            >
              {done.lectureId ? "افتح المحاضرة" : "افتح محاضراتي"}
            </Link>
            <Button variant="ghost" onClick={reset}>
              تفعيل كود آخر
            </Button>
          </div>
        </Card>
      ) : checked ? (
        <div className="flex flex-col gap-16 animate-fade-in-up">
          <Steps step={2} />
          {lectures.length === 0 ? (
            <Card className="flex flex-col items-center gap-8 py-32 text-center">
              <span className="flex size-[48px] items-center justify-center rounded-full bg-purple-haze text-strong" aria-hidden>
                <Layers className="size-[22px]" />
              </span>
              <p className="text-body font-bold text-strong">لا توجد محاضرات متاحة للشراء حاليًا</p>
              <p className="max-w-[26rem] text-body-sm text-charcoal">
                لا توجد في صفك محاضرة مدفوعة لم تفتحها بعد. لم يتم استخدام الكود، فاحتفظ به حتى تتم إضافة محاضرة جديدة.
              </p>
              <Button variant="ghost" onClick={reset}>
                غيّر الكود
              </Button>
            </Card>
          ) : (
            // RTL: the lecture picker takes the start (right); the summary with
            // the one action stays pinned on the end (left) while it scrolls.
            <div className="grid grid-cols-1 items-start gap-20 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <section className="flex flex-col gap-16" aria-labelledby="pick-title">
                <Card className="flex items-center gap-12 !p-12 lg:hidden">
                  <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-success-soft text-success-fg" aria-hidden>
                    <Check className="size-[16px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-sm font-semibold text-strong">
                      الكود صالح{checked.result.grade_name ? ` · ${checked.result.grade_name}` : ""}
                    </p>
                    <bdi dir="ltr" className="font-numeric text-caption tracking-[0.15em] text-charcoal">
                      {checked.code}
                    </bdi>
                  </div>
                  <button type="button" onClick={reset} className="shrink-0 rounded-buttons px-8 py-4 text-caption font-semibold text-brand hover:bg-purple-haze">
                    غيّر الكود
                  </button>
                </Card>
                <div className="flex flex-wrap items-end justify-between gap-12">
                  <div>
                    <h2 id="pick-title" className="text-body font-bold text-strong">اختر المحاضرة التي سيفتحها الكود</h2>
                    <p className="text-body-sm text-mid-gray">
                      المتاح لك: {formatLectures(lectures.length)} في {formatCourses(groups.length)}
                    </p>
                  </div>
                  {lectures.length > 6 && <SearchInput className="w-full sm:w-[16rem]" value={find} onChange={setFind} placeholder="ابحث عن محاضرة أو كورس" />}
                </div>
                <div className="flex flex-col gap-16" role="radiogroup" aria-labelledby="pick-title">
                  {shownGroups.length === 0 && <p className="py-16 text-center text-body-sm text-mid-gray">لا توجد محاضرة بهذا الاسم.</p>}
                  {shownGroups.map((g) => (
                    <section key={g.id} className="rounded-cards border border-fog bg-pure-white p-16 shadow-card">
                      <div className="mb-12 flex items-center gap-8">
                        <BookOpen className="size-[16px] shrink-0 text-brand" aria-hidden />
                        <p className="min-w-0 flex-1 truncate text-body-sm font-semibold text-strong">{g.course}</p>
                        <span className="shrink-0 text-caption text-mid-gray">{formatLectures(g.items.length)}</span>
                      </div>
                      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
                        {g.items.map((l) => {
                          const on = picked === l.id;
                          return (
                            <button
                              key={l.id}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => setPicked(l.id)}
                              className={`flex items-center gap-12 rounded-[14px] border-2 px-[14px] py-12 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 ${
                                on ? "border-aubergine bg-purple-haze" : "border-fog bg-canvas hover:border-aubergine/50 hover:bg-purple-haze"
                              }`}
                            >
                              <span
                                aria-hidden
                                className={`flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 transition ${
                                  on ? "border-aubergine bg-aubergine text-white" : "border-carbon/30"
                                }`}
                              >
                                {on && <Check className="size-[14px]" />}
                              </span>
                              <span className="min-w-0 flex-1 text-body-sm font-semibold text-strong">{l.name}</span>
                              <span className="shrink-0 font-numeric text-body-sm font-semibold text-money">{formatMoney(l.price)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
                <div className="sticky bottom-[72px] flex flex-col gap-8 rounded-[14px] border border-fog bg-pure-white p-12 shadow-pop lg:hidden">
                  <p className="min-w-0 truncate text-body-sm text-charcoal">
                    {chosen ? (
                      <>
                        ستفتح <span className="font-semibold text-strong">«{chosen.name}»</span>
                      </>
                    ) : (
                      "اختر محاضرة من القائمة أعلاه"
                    )}
                  </p>
                  {error && <p className="text-body-sm text-danger-fg">{error}</p>}
                  <Button className="w-full" loading={buy.isPending} disabled={!chosen} onClick={() => chosen && buy.mutate(chosen)}>
                    <Ticket className="size-[16px]" aria-hidden />
                    افتح المحاضرة بالكود
                  </Button>
                </div>
              </section>

              <aside className="hidden flex-col gap-16 rounded-cards border border-fog bg-pure-white p-20 shadow-card lg:sticky lg:top-[88px] lg:flex">
                <div className="flex items-start gap-12">
                  <span className="flex size-[40px] shrink-0 items-center justify-center rounded-full bg-success-soft text-success-fg" aria-hidden>
                    <Check className="size-[20px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm font-semibold text-strong">
                      الكود صالح{checked.result.grade_name ? ` · ${checked.result.grade_name}` : ""}
                    </p>
                    <bdi dir="ltr" className="font-numeric text-caption tracking-[0.15em] text-charcoal">
                      {checked.code}
                    </bdi>
                  </div>
                  <button type="button" onClick={reset} className="shrink-0 rounded-buttons px-8 py-4 text-caption font-semibold text-brand hover:bg-purple-haze">
                    غيّر الكود
                  </button>
                </div>
                <div className="border-t border-dashed border-fog pt-16">
                  <p className="text-caption text-mid-gray">سيفتح الكود</p>
                  {chosen ? (
                    <div className="mt-6 flex flex-col gap-4 animate-fade-in">
                      <p className="text-body font-bold text-strong">{chosen.name}</p>
                      <p className="text-caption text-charcoal">{chosen.course_name}</p>
                      <p className="mt-6 text-body-sm text-charcoal">
                        سعرها <span className="font-numeric font-semibold text-money">{formatMoney(chosen.price)}</span>، وتفتحها بالكود دون دفع.
                      </p>
                    </div>
                  ) : (
                    <p className="mt-6 text-body-sm text-charcoal">اختر محاضرة من القائمة.</p>
                  )}
                </div>
                {error && <p className="text-body-sm text-danger-fg">{error}</p>}
                <Button className="w-full" loading={buy.isPending} disabled={!chosen} onClick={() => chosen && buy.mutate(chosen)}>
                  <Ticket className="size-[16px]" aria-hidden />
                  افتح المحاضرة بالكود
                </Button>
                <p className="text-caption text-mid-gray">يستخدم الكود مرة واحدة فقط، ولا يتم صرفه إلا عند الضغط على الزر.</p>
              </aside>
            </div>
          )}
        </div>
      ) : (
        <Card className="flex flex-col gap-20 !p-24">
          <Steps step={1} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) check.mutate(code.trim());
            }}
            className="flex flex-col gap-16"
          >
            <Field
              label="الكود"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (error) setError(null);
              }}
              error={error ?? undefined}
              placeholder="XXXXXXXXXX"
              className="text-center font-numeric text-body tracking-[0.2em]"
            />
            <Button type="submit" loading={check.isPending || legacy.isPending} disabled={!code.trim()}>
              استخدم الكود
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}

/** Where the student is in the three real steps of using a code. */
function Steps({ step }: { step: 1 | 2 }) {
  const labels = ["أدخل الكود", "اختر المحاضرة", "ابدأ المذاكرة"];
  return (
    <ol className="flex items-center gap-8" aria-label="خطوات تفعيل الكود">
      {labels.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const now = n === step;
        return (
          // The current step takes the room its name needs: on phones an equal third cut it short.
          <li key={label} className={`flex min-w-0 items-center gap-8 ${now ? "flex-auto" : "flex-1"}`} aria-current={now ? "step" : undefined}>
            <span
              className={`flex size-[26px] shrink-0 items-center justify-center rounded-full font-numeric text-caption font-semibold ${
                done ? "bg-success-soft text-success-fg" : now ? "bg-aubergine text-white" : "bg-fog text-mid-gray"
              }`}
            >
              {done ? <Check className="size-[14px]" aria-hidden /> : n}
            </span>
            <span className={`truncate text-caption font-semibold ${now ? "text-strong" : "hidden text-mid-gray sm:inline"}`}>{label}</span>
            {n < labels.length && <span aria-hidden className={`h-[2px] min-w-[12px] flex-1 rounded-pills ${done ? "bg-success-fg/40" : "bg-fog"}`} />}
          </li>
        );
      })}
    </ol>
  );
}

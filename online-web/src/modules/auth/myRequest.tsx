import { useEffect, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CircleCheck, Clock } from "@/components/icons";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

/** The signup request sent from this browser, so whoever comes back finds where it
 *  stands instead of an empty form. Only what they need to recognise it is kept. */
export type MyRequest = {
  id: string;
  name: string;
  email: string;
  /** ISO time it was sent. */
  at: string;
  /** The approval is announced on WhatsApp. */
  whatsapp: boolean;
  /** As last seen: shown until the server answers, and while it can't be reached. */
  state: RequestState;
  /** What staff asked to correct, when returned. */
  reason?: string | null;
};
export type RequestState = "pending" | "returned" | "approved";

const KEY = "online.signup-request";
let mine = read();
const listeners = new Set<() => void>();

function read(): MyRequest | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as MyRequest | null;
    return r && typeof r.id === "string" && r.id ? r : null;
  } catch {
    return null;
  }
}
function tell() {
  listeners.forEach((l) => l());
}
export function rememberRequest(r: MyRequest | null) {
  mine = r;
  try {
    if (r) localStorage.setItem(KEY, JSON.stringify(r));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: known until the page is closed */
  }
  tell();
}
/** Signed in with it: nothing left to follow. */
export function requestDone(email: string) {
  if (mine?.email.toLowerCase() === email.trim().toLowerCase()) rememberRequest(null);
}
// Another tab sent one, or signed in with it.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== null && e.key !== KEY) return;
    mine = read();
    tell();
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useMyRequest(): MyRequest | null {
  const r = useSyncExternalStore(subscribe, () => mine);
  const { data } = useQuery({
    queryKey: ["my-signup-request", r?.id],
    queryFn: () => api.get<{ state: RequestState | "gone"; reason: string | null }>(`/auth/signup/requests/${r!.id}`),
    enabled: !!r,
    staleTime: 15_000,
    // The answer may come while they are looking at it.
    refetchInterval: r?.state === "pending" ? 60_000 : false,
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    if (!r || !data || (data.state === r.state && data.reason === (r.reason ?? null))) return;
    rememberRequest(data.state === "gone" ? null : { ...r, state: data.state, reason: data.reason });
  }, [r, data]);
  return r;
}

const LOOK: Record<RequestState, { icon: typeof Clock; tint: string; title: string; signIn: string }> = {
  pending: {
    icon: Clock,
    tint: "bg-soft-fill text-ink",
    title: "طلبك قيد المراجعة",
    signIn: "يمكنك تسجيل الدخول بهذا البريد بعد موافقة فريق المنصة على طلبك.",
  },
  returned: {
    icon: AlertCircle,
    tint: "bg-danger-soft text-danger-fg",
    title: "طلبك يحتاج إلى تعديل",
    signIn: "سجّل الدخول بالبريد وكلمة المرور اللذين اخترتهما، ثم عدّل بياناتك وأرسل الطلب من جديد.",
  },
  approved: {
    icon: CircleCheck,
    tint: "bg-ok-soft text-ok-fg",
    title: "تمت الموافقة على طلبك",
    signIn: "سجّل الدخول الآن بالبريد وكلمة المرور اللذين اخترتهما.",
  },
};

/** On the sign-in page: where the request stands. `refused` = why they were not let in, with the right password. */
export function RequestNotice({ state, refused }: { state: RequestState; refused?: string }) {
  const { icon: Icon, tint, title, signIn } = LOOK[state];
  return (
    <div role="status" className="flex animate-fade-in items-start gap-12 rounded-buttons border border-fog bg-pure-white p-16">
      <span className={`flex size-[36px] shrink-0 items-center justify-center rounded-pills ${tint}`}>
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-col gap-4 text-body-sm">
        <b className="text-strong">{refused && state === "pending" ? "طلبك ما زال قيد المراجعة" : title}</b>
        <p className="break-words text-charcoal">{refused ?? signIn}</p>
      </div>
    </div>
  );
}

const MAIN = "inline-flex min-h-[46px] items-center justify-center rounded-buttons bg-aubergine px-20 py-10 text-body-sm font-semibold text-white transition hover:bg-plum-shadow";

/** On the signup page, in the form's place. */
export function RequestCard({ request: r, onAnother }: { request: MyRequest; onAnother: () => void }) {
  const { icon: Icon, tint, title, signIn } = LOOK[r.state];
  const waiting = r.state === "pending";
  return (
    <section className="flex animate-fade-in-up flex-col gap-24 rounded-cards border border-fog bg-pure-white p-20 shadow-card sm:p-32">
      <div className="flex flex-col items-center gap-12 text-center">
        <span className={`flex size-[56px] items-center justify-center rounded-pills ${tint}`}>
          <Icon className="size-[26px]" aria-hidden />
        </span>
        <h1 className="text-subheading font-bold text-strong">{title}</h1>
        <p role="status" className="max-w-[30rem] text-body-sm text-charcoal">
          {waiting
            ? `وصلنا طلبك، ويراجع فريق المنصة بياناتك الآن. ${r.whatsapp ? "ستصلك رسالة على واتساب عند الموافقة، " : ""}ولا تحتاج إلى إرسال طلب آخر.`
            : signIn}
        </p>
      </div>
      {r.state === "returned" && r.reason && (
        <div className="flex flex-col gap-4 rounded-buttons bg-gold-soft px-16 py-12 text-body-sm">
          <b className="text-gold-fg">المطلوب تعديله</b>
          <p className="whitespace-pre-line break-words text-strong">{r.reason}</p>
        </div>
      )}
      <dl className="grid gap-12 rounded-buttons bg-canvas p-16 text-body-sm">
        {[
          ["الاسم", r.name],
          ["البريد الإلكتروني", <span key="e" dir="ltr" className="break-all">{r.email}</span>],
          ["تاريخ الإرسال", formatDateTime(r.at)],
        ].map(([k, v]) => (
          <div key={String(k)} className="flex flex-wrap items-baseline justify-between gap-x-16 gap-y-4">
            <dt className="text-mid-gray">{k}</dt>
            <dd className="font-semibold text-strong">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-12">
        <Link to={waiting ? "/" : "/login"} className={MAIN}>
          {waiting ? "الصفحة الرئيسية" : r.state === "returned" ? "تسجيل الدخول لتعديل الطلب" : "تسجيل الدخول"}
        </Link>
        <button type="button" onClick={onAnother} className="min-h-[40px] text-body-sm font-semibold text-brand hover:underline">
          {r.state === "returned" ? "نسيت كلمة المرور؟ ابدأ طلبًا جديدًا" : "إنشاء حساب لطالب آخر"}
        </button>
      </div>
    </section>
  );
}

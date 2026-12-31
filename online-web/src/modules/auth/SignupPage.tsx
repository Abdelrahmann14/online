import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useAuth } from "@/auth/AuthContext";
import { useAdminHome } from "@/pages/AdminLayout";
import type { CodeSent, SignupBody, SignupGrade, SignupOptions, SignupResult } from "@/auth/types";
import { BackLink, Button, ErrorState, Field, FieldError, FloatField, Loader } from "@/components/ui";
import { Check, ChevronLeft, CircleCheck, CircleX, Loader2, Lock, LogIn } from "@/components/icons";
import { api, ApiError, errorMessage } from "@/lib/api";
import { groupByStage } from "@/lib/grades";
import { AuthShell, PasswordInput } from "./AuthShell";
import { CodeStep } from "./CodeStep";
import { rememberRequest, RequestCard, useMyRequest } from "./myRequest";
import { arrivedRequest, forgetArrived, type ReturnedRequest } from "./SignupPageReturned";
import {
  acceptPhone,
  asciiDigits,
  ChoiceButton,
  DynamicField,
  fieldDomId,
  livePicks,
  PhoneBoxes,
  validateField,
  type AnswerValue,
  type Answers,
  type DigitMark,
  type FormField,
} from "./dynamicFields";

/* ───────────────────────────── form model ───────────────────────────── */

/* Core account fields: fixed in code and ALWAYS required. Everything else the
   teacher collects comes from the signup-form builder (`options.fields`). */
type Core = {
  /** One field: 3 to 5 Arabic names. Split into first/second name on submit. */
  full_name: string;
  /** Gmail username only; "@gmail.com" is fixed. */
  email: string;
  password: string;
  confirm: string;
  grade_id: string;
  gender: "" | "male" | "female";
  phone: string;
  website: string;
};
type CoreKey = keyof Core;

const EMPTY: Core = {
  full_name: "",
  email: "",
  password: "",
  confirm: "",
  grade_id: "",
  gender: "",
  phone: "",
  website: "",
};

const STEP1 = ["full_name", "email", "password", "confirm"];
const STEP2_CORE = ["grade_id", "gender", "phone"];

type Step = 1 | 2 | 3;
const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: "بيانات الحساب" },
  { n: 2, label: "بياناتك الدراسية" },
];
/** Only when staff ask for numbers confirmed on WhatsApp. */
const CODE_STEP = { n: 3 as const, label: "تأكيد الرقم" };

// Same rules as the server (SignupDtos) so most mistakes never leave the page.
const MOBILE = /^01[0125][0-9]{8}$/;
const GMAIL = "@gmail.com";
/** Arabic letters only: no diacritics, tatweel, digits or Latin. */
const AR = "ء-غف-ي";

/** Name as typed: Arabic letters and single spaces only, never a leading space. */
function cleanName(v: string): string {
  return v
    .replace(new RegExp(`[^${AR} ]`, "g"), "")
    .replace(/ {2,}/g, " ")
    .replace(/^ /, "");
}

/** Gmail username as typed: lowercase English letters, digits and dots only. */
function cleanEmail(v: string): string {
  const local = asciiDigits(v).split("@")[0];
  return local
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, "")
    // "@gmail.com" is already written after the box: never let it be typed twice.
    .replace(/gmail(\.com)?|\.com$/g, "")
    .slice(0, 30);
}

function nameError(v: string): string | undefined {
  const t = v.trim();
  if (!t) return "الاسم مطلوب";
  const words = t.split(/\s+/);
  if (words.length < 3) return "اكتب اسمك ثلاثياً على الأقل";
  if (words.length > 5) return "الاسم 5 أسماء كحد أقصى";
  if (words.some((w) => w.length < 2)) return "كل اسم حرفان على الأقل";
  return undefined;
}

function emailError(v: string): string | undefined {
  if (!v) return "البريد الإلكتروني مطلوب";
  if (!/[a-z]/.test(v)) return "ابدأ باسمك بالحروف الإنجليزية، مثل ahmed25";
  if ((v.match(/\d/g) ?? []).length < 2) return "يجب أن يحتوي على رقمين على الأقل، مثل ahmed25";
  if (v.length < 6) return "6 أحرف على الأقل قبل @gmail.com";
  if (/^\.|\.$|\.\./.test(v)) return "النقطة لا تأتي في البداية أو النهاية أو مكررة";
  return undefined;
}

function validate(f: Core, answers: Answers, fields: FormField[]): Record<string, string> {
  const e: Record<string, string | undefined> = {};
  e.full_name = nameError(f.full_name);
  e.email = emailError(f.email);
  if (!f.password) e.password = "كلمة المرور مطلوبة";
  else if (f.password.length < 6) e.password = "كلمة المرور 6 أحرف على الأقل";
  else if (f.password.length > 72) e.password = "كلمة المرور 72 حرفاً كحد أقصى";
  if (!f.confirm) e.confirm = "أعد كتابة كلمة المرور";
  else if (f.confirm !== f.password) e.confirm = "كلمتا المرور غير متطابقتين";
  if (!f.grade_id) e.grade_id = "اختر صفك الدراسي";
  if (!f.gender) e.gender = "اختر النوع";
  if (!f.phone) e.phone = "رقم الموبايل مطلوب";
  else if (f.phone.length < 11) e.phone = "رقم الموبايل 11 رقماً";
  else if (!MOBILE.test(f.phone)) e.phone = "رقم الموبايل يبدأ بـ 010 أو 011 أو 012 أو 015";
  for (const field of fields) e[field.key] = validateField(field, answers[field.key]);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(e)) if (v) out[k] = v;
  return out;
}

function passwordStrength(p: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!p) return { score: 0, label: "" };
  let s = 0;
  if (p.length >= 6) s++;
  if (p.length >= 10) s++;
  if (/[a-zA-Z]/.test(p) && /\d/.test(p)) s++;
  if (/[^a-zA-Z0-9]/.test(p) || (/[a-z]/.test(p) && /[A-Z]/.test(p))) s++;
  if (p.length < 6) s = 1;
  const score = Math.min(4, Math.max(1, s)) as 1 | 2 | 3 | 4;
  return { score, label: ["", "ضعيفة", "مقبولة", "جيدة", "قوية"][score] };
}

/* Draft survives a refresh or an accidental back. Passwords are never stored. */
const DRAFT_KEY = "online.signup-draft";
type Draft = { core: Core; answers: Answers };
function loadDraft(): Draft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return { core: EMPTY, answers: {} };
    const d = JSON.parse(raw) as Partial<{ core: Partial<Core>; answers: Answers }>;
    const core = { ...EMPTY, ...(d.core ?? {}), password: "", confirm: "", website: "" };
    // Drafts from the older form (first/second name, full email) fit the new rules.
    core.full_name = cleanName(String(core.full_name ?? "")).trim();
    core.email = cleanEmail(String(core.email ?? ""));
    core.phone = acceptPhone("", String(core.phone ?? ""));
    return {
      core,
      answers: d.answers && typeof d.answers === "object" ? d.answers : {},
    };
  } catch {
    return { core: EMPTY, answers: {} };
  }
}
/** The form as it was sent, for a request staff sent back. */
function draftOf(r: ReturnedRequest, password: string): Draft {
  const core: Core = {
    ...EMPTY,
    full_name: cleanName(`${r.first_name} ${r.second_name}`).trim(),
    email: cleanEmail(r.email),
    phone: acceptPhone("", r.phone ?? ""),
    grade_id: r.grade_id ?? "",
    gender: r.gender ?? "",
    password,
    confirm: password,
  };
  return { core, answers: r.answers };
}
function saveDraft(core: Core, answers: Answers) {
  try {
    const { password: _p, confirm: _c, website: _w, ...rest } = core;
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ core: rest, answers }));
  } catch {
    /* storage unavailable: the form still works */
  }
}
function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

/** Whether a number is on WhatsApp, asked as soon as it is typed whole. Undefined while
 *  asking or not asked; null = no word (then sending the form settles it). */
function useOnWhatsApp(number: unknown, enabled: boolean) {
  const phone = typeof number === "string" && MOBILE.test(number) ? number : "";
  const q = useQuery({
    queryKey: ["on-whatsapp", phone],
    queryFn: () => api.post<{ on_whatsapp: boolean | null }>("/auth/signup/numbers", { phone }).then((r) => r.on_whatsapp),
    enabled: enabled && !!phone,
    retry: false,
    // As long as the server trusts a "no": the student may install WhatsApp and come back.
    staleTime: (query) => (query.state.data == null ? 0 : 10 * 60_000),
  });
  return { asking: q.isFetching, mark: ({ true: "ok", false: "bad" } as const)[String(q.data)] as DigitMark | undefined };
}
/** Also the server's words when the form is sent: shown the same way. */
const NOT_ON_WHATSAPP = "هذا الرقم غير مسجّل على واتساب. اكتب رقمًا عليه واتساب";
const PARENT_PHONE = "parent_phone";

/* The code being waited for. A phone may drop this page while WhatsApp is open
   on top of it: coming back lands on the same code, not on an empty form. */
const CODE_KEY = "online.signup-code";
function savedCodeId(): string | null {
  try {
    return sessionStorage.getItem(CODE_KEY);
  } catch {
    return null;
  }
}
function saveCodeId(id: string | null) {
  try {
    if (id) sessionStorage.setItem(CODE_KEY, id);
    else sessionStorage.removeItem(CODE_KEY);
  } catch {
    /* ignore */
  }
}

/** Long inputs take the full row; short ones pair up on wider screens. */
const WIDE_TYPES = new Set(["textarea", "radio", "multiselect", "checkbox", "phone"]);

/* ─────────────────────────────── page ─────────────────────────────── */

export function SignupPage() {
  const { user, isAdmin, adopt } = useAuth();
  const adminHome = useAdminHome();
  const navigate = useNavigate();
  const location = useLocation();
  // `open`: the course picked on the landing page, if any: it opens after signup.
  // `returned`: staff sent the request back; what they asked to correct (may be empty).
  const state = location.state as { open?: string; returned?: string } | null;
  const { open, returned } = state ?? {};
  // A request already sent from here is shown in the form's place, unless this is for somebody else.
  const mine = useMyRequest();
  const [another, setAnother] = useState(false);

  const optionsQ = useQuery({
    queryKey: ["signup-options"],
    queryFn: () => api.get<SignupOptions>("/auth/signup/options"),
    staleTime: 60_000,
  });
  const fields = useMemo(() => optionsQ.data?.fields ?? [], [optionsQ.data]);

  const [initial] = useState(() => {
    const arrived = arrivedRequest();
    if (!arrived) return loadDraft();
    saveCodeId(null); // a code asked for before belongs to an older form
    return draftOf(arrived.request, arrived.password);
  });
  useEffect(forgetArrived, []);
  const [form, setForm] = useState<Core>(initial.core);
  const [answers, setAnswers] = useState<Answers>(initial.answers);
  const [step, setStep] = useState<Step>(1);
  const [code, setCode] = useState<CodeSent | null>(null);
  const [resuming, setResuming] = useState(() => savedCodeId() != null);
  const [resumeError, setResumeError] = useState<unknown>(null);
  const [resumeTry, setResumeTry] = useState(0);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [tried, setTried] = useState<{ 1: boolean; 2: boolean }>({ 1: false, 2: false });
  const [serverErrors, setServerErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Set when they try to type "@": the domain is fixed, so we say so.
  const [atNotice, setAtNotice] = useState(false);
  // Set right before the account exists, so the "already signed in" redirect
  // below doesn't race our own navigation to the new student's grade.
  const creating = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => saveDraft(form, answers), [form, answers]);

  useEffect(() => {
    const id = savedCodeId();
    if (!id) return;
    let gone = false;
    api
      .get<CodeSent>(`/auth/signup/codes/${id}`)
      .then((c) => {
        if (gone) return;
        setCode(c);
        setStep(3);
        setResuming(false);
      })
      .catch((e) => {
        if (gone) return;
        if (e instanceof ApiError && e.status === 404) {
          saveCodeId(null); // half an hour passed: start over, from the draft
          setFormError(e.detail);
          setResuming(false);
        } else {
          setResumeError(e); // a weak line: the code may still be good
        }
      });
    return () => {
      gone = true;
    };
  }, [resumeTry]);

  // Move focus to the step heading when the step changes (screen readers +
  // keyboard users land at the top of the new fields).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // The code step focuses its own boxes.
    if (step !== 3) headingRef.current?.focus();
  }, [step]);

  const verify = !!optionsQ.data?.verify_whatsapp;
  const askedPhone = useOnWhatsApp(form.phone, verify && step === 2);
  const askedParent = useOnWhatsApp(answers[PARENT_PHONE], verify && step === 2 && fields.some((f) => f.key === PARENT_PHONE));
  const seen = (k: string, asked: typeof askedPhone) =>
    serverErrors[k] === NOT_ON_WHATSAPP ? { asking: false, mark: "bad" as const } : asked;
  const phoneWa = seen("phone", askedPhone);
  const parentWa = seen(PARENT_PHONE, askedParent);

  const clientErrors = useMemo(() => validate(form, answers, fields), [form, answers, fields]);
  const step2Keys = useMemo(() => [...STEP2_CORE, ...fields.map((f) => f.key)], [fields]);

  if (user && !creating.current) {
    return <Navigate to={isAdmin ? adminHome : "/user"} replace />;
  }

  function clearServer(k: string) {
    if (serverErrors[k]) setServerErrors((s) => ({ ...s, [k]: undefined }));
    setFormError(null);
  }
  function set<K extends CoreKey>(k: K, v: Core[K]) {
    setForm((f) => ({ ...f, [k]: v }));
    clearServer(k);
  }
  function setAnswer(k: string, v: AnswerValue) {
    setAnswers((a) => ({ ...a, [k]: v }));
    clearServer(k);
  }
  const touch = (k: string) => setTouched((t) => (t[k] ? t : { ...t, [k]: true }));

  function stepOf(k: string): 1 | 2 {
    return STEP1.includes(k) ? 1 : 2;
  }
  /** Server message first; client message once the field was left or the step submitted. */
  function errorFor(k: string): string | undefined {
    // Said by the number's own mark (WhatsAppMark).
    if (serverErrors[k] && serverErrors[k] !== NOT_ON_WHATSAPP) return serverErrors[k];
    if (touched[k] || tried[stepOf(k)]) return clientErrors[k];
    return undefined;
  }

  function focusField(key: string) {
    requestAnimationFrame(() => {
      const el = document.getElementById(fieldDomId(key));
      el?.focus();
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }

  function next(e: FormEvent) {
    e.preventDefault();
    setTried((t) => ({ ...t, 1: true }));
    const bad = STEP1.find((k) => clientErrors[k]);
    if (bad) {
      focusField(bad);
      return;
    }
    setFormError(null);
    setStep(2);
  }

  /** The server's answer to the form, or to the code. */
  function proceed(res: SignupResult) {
    if (res.step === "code") {
      saveCodeId(res.code.id);
      setCode(res.code);
      setStep(3);
      return;
    }
    saveCodeId(null);
    clearDraft();
    if (res.step === "review") {
      rememberRequest({
        id: res.request_id,
        name: form.full_name.trim(),
        email: form.email + GMAIL,
        at: new Date().toISOString(),
        // Numbers are being checked = the platform's WhatsApp works, so the approval is announced there.
        whatsapp: verify,
        state: "pending",
      });
      setForm(EMPTY);
      setAnswers({});
      setCode(null);
      setTried({ 1: false, 2: false });
      setTouched({});
      setStep(1);
      setAnother(false);
      navigate(location.pathname, { replace: true, state: { open } });
      return;
    }
    creating.current = true;
    adopt(res.session);
    toast.success(`مرحبًا ${res.session.user.first_name}، تم إنشاء حسابك`);
    // Straight to what they came for: a deep link, or their home (courses follow their grade).
    navigate(open ?? "/user", { replace: true });
  }

  /** Refused with field messages: back to the form, each under its field. */
  function showFieldErrors(err: unknown): boolean {
    const fieldErrors: Record<string, string> = { ...(err instanceof ApiError ? err.errors : {}) };
    // The server checks first/second name separately; both live in one field here.
    const nameMsg = fieldErrors.first_name ?? fieldErrors.second_name;
    delete fieldErrors.first_name;
    delete fieldErrors.second_name;
    if (nameMsg) fieldErrors.full_name = nameMsg;
    const keys = Object.keys(fieldErrors);
    if (!keys.length) return false;
    setServerErrors(fieldErrors);
    // About a field this page does not show (yet): said in words instead.
    const unseen = keys.filter((k) => stepOf(k) === 2 && !step2Keys.includes(k));
    if (unseen.length) setFormError(unseen.map((k) => fieldErrors[k]).join("، "));
    if (keys.some((k) => stepOf(k) === 1)) setStep(1);
    else {
      setStep(2);
      focusField(keys[0]);
    }
    return true;
  }

  async function confirmCode(typed: string) {
    try {
      proceed(await api.post<SignupResult>(`/auth/signup/codes/${code!.id}`, { code: typed }));
    } catch (err) {
      if (err instanceof ApiError && !err.errors.code) {
        // Too late, or the form itself is no longer accepted (email taken meanwhile).
        const back = showFieldErrors(err);
        if (back || err.status === 404) {
          saveCodeId(null);
          // Staff may have changed the form since it was sent: show it as it is now.
          if (back) void optionsQ.refetch();
          else {
            setFormError(err.detail);
            setStep(2);
          }
        }
      }
      throw err;
    }
  }

  async function resendCode(): Promise<CodeSent> {
    const path = `/auth/signup/codes/${code!.id}`;
    try {
      return await api.post<CodeSent>(`${path}/resend`);
    } catch (err) {
      // The answer can be lost on a weak line after the code went out: go on with that code.
      const now = await api.get<CodeSent>(path).catch(() => null);
      if (now && now.seconds > 0) return now;
      throw err;
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried({ 1: true, 2: true });
    if (STEP1.some((k) => clientErrors[k])) {
      setStep(1);
      return;
    }
    const bad = step2Keys.find((k) => clientErrors[k]);
    if (bad) {
      focusField(bad);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      // Only the fields the teacher currently shows are sent.
      const sent: Answers = {};
      for (const f of fields) {
        const v = livePicks(f, answers[f.key]);
        if (v !== undefined) sent[f.key] = v;
      }
      const [first, ...rest] = form.full_name.trim().split(/\s+/);
      const body: SignupBody = {
        first_name: first,
        second_name: rest.join(" "),
        email: form.email + GMAIL,
        password: form.password,
        phone: form.phone,
        grade_id: form.grade_id,
        gender: form.gender as "male" | "female",
        answers: sent,
        website: form.website,
      };
      proceed(await api.post<SignupResult>("/auth/signup", body));
    } catch (err) {
      if (!showFieldErrors(err)) setFormError(errorMessage(err, "تعذّر إنشاء الحساب. حاول مرة أخرى"));
      // The teacher may have changed the form meanwhile: pick up the latest.
      optionsQ.refetch();
    } finally {
      setSubmitting(false);
    }
  }

  const closed = optionsQ.data && !optionsQ.data.enabled;
  const steps = verify || step === 3 ? [...STEPS, CODE_STEP] : STEPS;

  if (mine && !another && returned == null && !resuming && step !== 3) {
    return (
      <AuthShell>
        <RequestCard request={mine} onAnother={() => setAnother(true)} />
      </AuthShell>
    );
  }
  if (resuming) {
    return (
      <AuthShell wide>
        {resumeError ? (
          <div className="flex flex-col items-center gap-8">
            <ErrorState
              message="تعذّر الرجوع إلى خطوة تأكيد الرقم"
              error={resumeError}
              onRetry={() => {
                setResumeError(null);
                setResumeTry((n) => n + 1);
              }}
            />
            <Button
              variant="ghost"
              onClick={() => {
                saveCodeId(null);
                setResuming(false);
              }}
            >
              البدء من جديد
            </Button>
          </div>
        ) : (
          <Loader />
        )}
      </AuthShell>
    );
  }

  return (
    <AuthShell wide>
      {closed ? (
        <SignupClosed />
      ) : (
        <>
          <div className="mb-24 flex flex-col gap-6 text-center">
            <h1 className="text-subheading font-bold text-strong">{returned != null ? "تعديل طلبك" : "إنشاء حساب طالب"}</h1>
            {returned == null && (
              <p className="text-body-sm text-mid-gray">
                لديك حساب بالفعل؟{" "}
                <Link to="/login" state={location.state} className="font-semibold text-brand hover:underline">
                  سجّل الدخول
                </Link>
              </p>
            )}
          </div>

          <Stepper steps={steps} step={step} onBack={setStep} />
          {returned && step !== 3 && (
            <div className="mb-20 flex flex-col gap-4 rounded-buttons bg-gold-soft px-16 py-12 text-body-sm">
              <b className="text-gold-fg">المطلوب تعديله</b>
              <p className="whitespace-pre-line break-words text-strong">{returned}</p>
            </div>
          )}

          <h3 ref={headingRef} tabIndex={-1} className="sr-only">
            الخطوة {step} من {steps.length}: {steps[step - 1].label}
          </h3>

          {step === 3 && code ? (
            <div className="animate-fade-in">
              <CodeStep
                key={code.id}
                sent={code}
                onConfirm={confirmCode}
                onResend={resendCode}
                onEdit={() => {
                  saveCodeId(null);
                  setStep(2);
                }}
                editLabel="تعديل البيانات"
              />
            </div>
          ) : step === 1 ? (
            <form key="s1" onSubmit={next} className="flex animate-fade-in flex-col gap-16" noValidate>
              {formError && <FormError message={formError} />}
              <div className="flex flex-col gap-6">
                <Field
                  id={fieldDomId("full_name")}
                  label="الاسم الكامل"
                  autoComplete="name"
                  lang="ar"
                  value={form.full_name}
                  onChange={(e) => set("full_name", cleanName(e.target.value))}
                  onBlur={() => {
                    set("full_name", form.full_name.trim());
                    touch("full_name");
                  }}
                  error={errorFor("full_name")}
                />
                {!errorFor("full_name") && (
                  <p className="text-caption text-mid-gray">بالحروف العربية، من 3 إلى 5 أسماء بينها مسافة واحدة.</p>
                )}
              </div>
              <div className="flex flex-col gap-6">
                <FloatField label="البريد الإلكتروني" htmlFor={fieldDomId("email")} filled invalid={!!errorFor("email")}>
                  <div dir="ltr" data-invalid={errorFor("email") ? "true" : undefined} className="field-box flex items-center !py-0 !pe-16 !ps-0">
                    <input
                      id={fieldDomId("email")}
                      name="email"
                      type="text"
                      inputMode="email"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="ahmed25"
                      value={form.email}
                      onKeyDown={(e) => {
                        if (e.key === "@") {
                          e.preventDefault();
                          setAtNotice(true);
                        }
                      }}
                      onChange={(e) => {
                        const next = cleanEmail(e.target.value);
                        if (next.length < e.target.value.length && /@|gmail/i.test(e.target.value)) setAtNotice(true);
                        set("email", next);
                      }}
                      onBlur={() => touch("email")}
                      aria-invalid={errorFor("email") ? true : undefined}
                      aria-describedby={`${fieldDomId("email")}-hint`}
                      className="min-w-0 flex-1 bg-transparent py-10 ps-16 outline-none placeholder:text-steel"
                    />
                    <span className="select-none text-mid-gray">{GMAIL}</span>
                  </div>
                </FloatField>
                {errorFor("email") ? (
                  <FieldError message={errorFor("email")!} />
                ) : (
                  <p id={`${fieldDomId("email")}-hint`} aria-live="polite" className={`text-caption ${atNotice ? "font-semibold text-brand" : "text-mid-gray"}`}>
                    {atNotice
                      ? "اكتب اسم البريد فقط، ويُضاف @gmail.com تلقائيًا."
                      : "حروف إنجليزية وأرقام فقط، ورقمان على الأقل."}
                  </p>
                )}
              </div>
              {serverErrors.email && (
                <p className="-mt-8 text-caption text-mid-gray">
                  إذا كان هذا بريدك،{" "}
                  <Link to="/login" className="font-semibold text-brand hover:underline">
                    سجّل الدخول به
                  </Link>
                  .
                </p>
              )}
              <PasswordInput
                id={fieldDomId("password")}
                label="كلمة المرور"
                autoComplete="new-password"
                value={form.password}
                onChange={(v) => set("password", v)}
                onBlur={() => touch("password")}
                error={errorFor("password")}
                hint={<StrengthMeter password={form.password} />}
              />
              <PasswordInput
                id={fieldDomId("confirm")}
                label="تأكيد كلمة المرور"
                autoComplete="new-password"
                value={form.confirm}
                onChange={(v) => set("confirm", v)}
                onBlur={() => touch("confirm")}
                error={errorFor("confirm")}
              />
              <Button type="submit" className="mt-4 w-full">
                التالي
                <ChevronLeft className="size-[18px]" />
              </Button>
            </form>
          ) : (
            <form key="s2" onSubmit={submit} className="relative flex animate-fade-in flex-col gap-20" noValidate>
              <Honeypot value={form.website} onChange={(v) => set("website", v)} />

              <fieldset className="flex flex-col gap-10">
                <legend className="mb-6 text-caption font-semibold text-charcoal">الصف الدراسي</legend>
                {optionsQ.isLoading ? (
                  <Loader />
                ) : optionsQ.isError ? (
                  <ErrorState message="تعذّر تحميل بيانات النموذج" error={optionsQ.error} onRetry={() => optionsQ.refetch()} />
                ) : (
                  <GradePicker
                    grades={optionsQ.data?.grades ?? []}
                    value={form.grade_id}
                    onChange={(id) => {
                      set("grade_id", id);
                      touch("grade_id");
                    }}
                    invalid={!!errorFor("grade_id")}
                  />
                )}
                {errorFor("grade_id") && <FieldError message={errorFor("grade_id")!} />}
              </fieldset>

              <div className="grid grid-cols-1 gap-16">
                <fieldset className="flex flex-col gap-6">
                  <legend className="mb-6 text-caption font-semibold text-charcoal">النوع</legend>
                  <div id={fieldDomId("gender")} tabIndex={-1} role="radiogroup" className="grid grid-cols-2 gap-8 outline-none">
                    {[
                      { value: "male" as const, label: "طالب" },
                      { value: "female" as const, label: "طالبة" },
                    ].map((o) => (
                      <ChoiceButton
                        key={o.value}
                        checked={form.gender === o.value}
                        invalid={!!errorFor("gender")}
                        onClick={() => {
                          set("gender", o.value);
                          touch("gender");
                        }}
                      >
                        {o.label}
                      </ChoiceButton>
                    ))}
                  </div>
                  {errorFor("gender") && <FieldError message={errorFor("gender")!} />}
                </fieldset>
              </div>

              <div className="flex flex-col gap-6">
                <PhoneBoxes
                  id={fieldDomId("phone")}
                  label="رقم الموبايل"
                  autoComplete="tel-national"
                  value={form.phone}
                  onChange={(v) => set("phone", v)}
                  onBlur={() => touch("phone")}
                  error={errorFor("phone")}
                  mark={phoneWa.mark}
                />
                {!errorFor("phone") && <WhatsAppMark {...phoneWa} />}
                {verify && !errorFor("phone") && (
                  <p className="text-caption text-mid-gray">
                    رقمك ورقم ولي الأمر يجب أن يكون عليهما واتساب، ويمكن أن يكونا رقمًا واحدًا. سنرسل كودًا إلى رقمك لتأكيده.
                  </p>
                )}
              </div>

              {fields.length > 0 && (
                <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
                  {fields.map((f) => (
                    <div key={f.key} className={`flex flex-col gap-6 ${WIDE_TYPES.has(f.type) ? "sm:col-span-2" : ""}`}>
                      <DynamicField
                        field={f}
                        value={answers[f.key]}
                        onChange={(v) => setAnswer(f.key, v)}
                        onBlur={() => touch(f.key)}
                        error={errorFor(f.key)}
                        mark={f.key === PARENT_PHONE ? parentWa.mark : undefined}
                      />
                      {f.key === PARENT_PHONE && !errorFor(f.key) && <WhatsAppMark {...parentWa} />}
                    </div>
                  ))}
                </div>
              )}

              {formError && <FormError message={formError} />}

              <div className="flex flex-col-reverse gap-12 sm:flex-row">
                <BackLink label="رجوع" onClick={() => setStep(1)} disabled={submitting} className="h-auto self-stretch sm:self-auto" />
                <Button type="submit" loading={submitting} className="flex-1">
                  {verify ? "إرسال كود التأكيد" : returned != null ? "إرسال الطلب" : "إنشاء الحساب"}
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </AuthShell>
  );
}

/* ───────────────────────────── pieces ───────────────────────────── */

/** Under a number: being looked up, found on WhatsApp, or not there. */
function WhatsAppMark({ asking, mark }: { asking: boolean; mark?: DigitMark }) {
  const Icon = mark === "ok" ? CircleCheck : CircleX;
  return (
    <p
      role="status"
      className={`flex items-center gap-8 empty:hidden ${
        mark ? `text-body-sm font-semibold ${mark === "ok" ? "text-ok-fg" : "text-danger-fg"}` : "text-caption text-mid-gray"
      }`}
    >
      {asking ? (
        <>
          <Loader2 className="size-[16px] shrink-0 animate-spin" aria-hidden />
          نتأكد من وجود واتساب على الرقم
        </>
      ) : mark ? (
        <>
          <Icon className={`size-[20px] shrink-0 animate-mark-pop ${mark === "ok" ? "[animation-delay:0.3s]" : ""}`} aria-hidden />
          {mark === "ok" ? "الرقم عليه واتساب" : NOT_ON_WHATSAPP}
        </>
      ) : null}
    </p>
  );
}

function FormError({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-buttons bg-danger-soft px-12 py-10">
      <FieldError message={message} />
    </div>
  );
}

function Stepper({ steps, step, onBack }: { steps: typeof STEPS; step: Step; onBack: (to: Step) => void }) {
  return (
    <ol className={`mb-24 grid gap-8 ${steps.length === 3 ? "grid-cols-3" : "grid-cols-2"}`} aria-label="خطوات التسجيل">
      {steps.map((s) => {
        const done = step > s.n;
        const current = step === s.n;
        const content = (
          <>
            <span className={`h-[4px] w-full rounded-pills transition-colors duration-300 ${done || current ? "bg-aubergine" : "bg-fog"}`} />
            <span className="flex items-center gap-6 text-caption font-semibold">
              <span
                className={`flex size-[20px] items-center justify-center rounded-pills text-eyebrow font-semibold ${
                  done ? "bg-success text-white" : current ? "bg-aubergine text-white" : "bg-fog text-mid-gray"
                }`}
              >
                {done ? <Check className="size-[12px]" /> : <span className="font-numeric">{s.n}</span>}
              </span>
              <span className={current ? "text-strong" : "text-mid-gray"}>{s.label}</span>
            </span>
          </>
        );
        return (
          <li key={s.n} aria-current={current ? "step" : undefined}>
            {done && step !== 3 ? (
              <button type="button" onClick={() => onBack(s.n)} className="flex w-full flex-col items-start gap-8 rounded-tags text-start hover:opacity-80">
                {content}
              </button>
            ) : (
              <div className="flex flex-col items-start gap-8">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function StrengthMeter({ password }: { password: string }) {
  const { score, label } = passwordStrength(password);
  const color = ["bg-fog", "bg-danger", "bg-gold", "bg-info", "bg-success"][score];
  const text = ["text-mid-gray", "text-danger-fg", "text-gold-fg", "text-info-fg", "text-success-fg"][score];
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-4 gap-4" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-[4px] rounded-pills transition-colors duration-200 ${i <= score ? color : "bg-fog"}`} />
        ))}
      </div>
      <p className="text-caption text-mid-gray" aria-live="polite">
        {score ? (
          <>
            قوة كلمة المرور: <span className={`font-semibold ${text}`}>{label}</span>
            {score < 3 && " · أضف أرقاماً وحروفاً واجعلها أطول"}
          </>
        ) : (
          "6 أحرف على الأقل، ويفضل الجمع بين الحروف والأرقام."
        )}
      </p>
    </div>
  );
}

function GradePicker({
  grades,
  value,
  onChange,
  invalid,
}: {
  grades: SignupGrade[];
  value: string;
  onChange: (id: string) => void;
  invalid: boolean;
}) {
  if (grades.length === 0) {
    return <p className="rounded-buttons bg-canvas px-12 py-10 text-caption text-mid-gray">لا توجد صفوف متاحة للتسجيل حالياً.</p>;
  }
  return (
    <div id={fieldDomId("grade_id")} tabIndex={-1} className="flex flex-col gap-12 outline-none">
      {groupByStage(grades, (g) => g.stage).map((grp) => {
        const list = grp.items;
        return (
          <div key={grp.stage ?? "-"} className="flex flex-col gap-6">
            {grp.stage && <span className="text-eyebrow font-semibold text-steel">{grp.stage}</span>}
            <div role="radiogroup" aria-label={grp.stage ?? "الصف الدراسي"} className="grid grid-cols-2 gap-8 sm:grid-cols-3">
              {list.map((g) => (
                <ChoiceButton key={g.id} checked={value === g.id} onClick={() => onChange(g.id)} invalid={invalid}>
                  {g.label}
                </ChoiceButton>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Invisible to people and screen readers; naive bots fill it and get rejected. */
function Honeypot({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div aria-hidden className="pointer-events-none absolute -start-[9999px] top-0 h-0 w-0 overflow-hidden">
      <label>
        Website
        <input tabIndex={-1} autoComplete="off" name="website" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  );
}

function SignupClosed() {
  return (
    <div className="flex flex-col items-start gap-16 rounded-cards border border-fog bg-pure-white p-24 shadow-card">
      <span className="flex size-[44px] items-center justify-center rounded-pills bg-gold-soft text-gold-fg">
        <Lock className="size-5" />
      </span>
      <div className="flex flex-col gap-6">
        <h2 className="text-body font-bold text-strong">التسجيل متوقف حالياً</h2>
        <p className="text-body-sm text-mid-gray">
          يُنشئ فريق المنصة الحسابات الجديدة حاليًا. إذا كان لديك حساب، سجّل الدخول به.
        </p>
      </div>
      <Link
        to="/login"
        className="inline-flex items-center gap-8 rounded-buttons bg-aubergine px-20 py-10 text-body-sm font-semibold text-white hover:bg-plum-shadow"
      >
        <LogIn className="size-[16px]" />
        تسجيل الدخول
      </Link>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "@/auth/AuthContext";
import type { CodeSent, LoginResponse } from "@/auth/types";
import { Button, ErrorState, Field, FieldError, Loader } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import { PasswordInput } from "./AuthShell";
import { CodeStep, keptCode, resendCode } from "./CodeStep";
import { PhoneBoxes } from "./dynamicFields";
import { requestDone } from "./myRequest";

const MOBILE = /^01[0125][0-9]{8}$/;
const kept = keptCode("online.reset-code");

type Key = "email" | "phone" | "password" | "confirm";

/**
 * On the sign-in page (/login?forgot): the account's email and number, a new
 * password, then the code sent to that number. The old password keeps working
 * until the code is typed.
 */
export function ForgotPassword({
  email,
  onEmail,
  fullEmail,
  onChanged,
}: {
  email: string;
  onEmail: (v: string) => void;
  /** Completes an email typed without its ending. */
  fullEmail: (typed: string) => string;
  /** Changed, but the account can't sign in now: signing in says why. The password
   *  is empty when the page was reloaded while the code was being read. */
  onChanged: (email: string, password: string) => void;
}) {
  const { adopt } = useAuth();
  const { state } = useLocation();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<Partial<Record<Key, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<CodeSent | null>(null);
  // A phone may drop the page while WhatsApp is open: coming back lands on the same code.
  const [resuming, setResuming] = useState(() => kept.get() != null);
  const [resumeError, setResumeError] = useState<unknown>(null);
  const [resumeTry, setResumeTry] = useState(0);

  useEffect(() => {
    const id = kept.get();
    if (!id) return;
    let gone = false;
    api
      .get<CodeSent>(`/auth/reset/${id}`)
      .then((c) => {
        if (gone) return;
        setCode(c);
        setResuming(false);
      })
      .catch((e) => {
        if (gone) return;
        if (e instanceof ApiError && e.status === 404) startOver(e.detail);
        else setResumeError(e); // a weak line: the code may still be good
      });
    return () => {
      gone = true;
    };
  }, [resumeTry]);

  function startOver(why: string | null) {
    kept.set(null);
    setCode(null);
    setResuming(false);
    setResumeError(null);
    setError(why);
  }

  const wrong: Partial<Record<Key, string>> = {
    email: email.trim() ? undefined : "البريد الإلكتروني مطلوب",
    phone: !phone
      ? "رقم الموبايل مطلوب"
      : phone.length < 11
        ? "رقم الموبايل 11 رقماً"
        : MOBILE.test(phone)
          ? undefined
          : "رقم الموبايل يبدأ بـ 010 أو 011 أو 012 أو 015",
    password: !password
      ? "كلمة المرور مطلوبة"
      : password.length < 6
        ? "كلمة المرور 6 أحرف على الأقل"
        : password.length > 72
          ? "كلمة المرور 72 حرفاً كحد أقصى"
          : undefined,
    confirm: !confirm ? "أعد كتابة كلمة المرور" : confirm !== password ? "كلمتا المرور غير متطابقتين" : undefined,
  };
  const errorFor = (k: Key) => refused[k] ?? (tried ? wrong[k] : undefined);
  /** Typing in a field takes back what was said about it. */
  const typed = (k: Key, set: (v: string) => void) => (v: string) => {
    set(v);
    setError(null);
    setRefused((r) => ({ ...r, [k]: undefined }));
  };

  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy) return; // Enter again while the first is on its way: one code, not two
    setTried(true);
    const bad = (["email", "phone", "password", "confirm"] as const).find((k) => wrong[k]);
    if (bad) {
      document.getElementById(`fp-${bad}`)?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const address = fullEmail(email);
    onEmail(address);
    try {
      const sent = await api.post<CodeSent>("/auth/reset", { email: address, phone, password });
      kept.set(sent.id);
      setCode(sent);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) setRefused(err.errors);
      else setError(errorMessage(err, "تعذّر إرسال الكود. حاول مرة أخرى"));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode(digits: string) {
    let done: { email: string; session: LoginResponse | null };
    try {
      done = await api.post(`/auth/reset/${code!.id}`, { code: digits });
    } catch (err) {
      if (err instanceof ApiError && !err.errors.code && (err.status === 404 || err.status === 409)) startOver(err.detail);
      throw err;
    }
    kept.set(null);
    toast.success("تم تغيير كلمة المرور");
    if (done.session) {
      requestDone(done.email);
      adopt(done.session); // the sign-in page goes on from here by itself
    } else onChanged(done.email, password);
  }

  if (resuming) {
    return resumeError ? (
      <div className="flex flex-col items-center gap-8">
        <ErrorState
          message="تعذّر الرجوع إلى خطوة تأكيد الرقم"
          error={resumeError}
          onRetry={() => {
            setResumeError(null);
            setResumeTry((n) => n + 1);
          }}
        />
        <Button variant="ghost" onClick={() => startOver(null)}>
          البدء من جديد
        </Button>
      </div>
    ) : (
      <Loader />
    );
  }

  return (
    <div className="flex animate-fade-in flex-col gap-24">
      <div className="flex flex-col gap-8 text-center">
        <h1 className="text-subheading font-bold text-strong">{code ? "تأكيد الرقم" : "تغيير كلمة المرور"}</h1>
        {!code && (
          <p className="text-balance text-body-sm text-charcoal">
            اكتب البريد ورقم الموبايل المسجّلين في حسابك، وسنرسل كودًا على واتساب إلى هذا الرقم.
          </p>
        )}
      </div>

      {code ? (
        <CodeStep
          key={code.id}
          sent={code}
          onConfirm={confirmCode}
          onResend={() => resendCode(`/auth/reset/${code.id}`)}
          onEdit={() => startOver(null)}
          editLabel="تعديل البيانات"
        />
      ) : (
        <form onSubmit={send} className="flex flex-col gap-16" noValidate>
          <Field
            id="fp-email"
            label="البريد الإلكتروني"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            dir="ltr"
            value={email}
            onChange={(e) => typed("email", onEmail)(e.target.value)}
            onBlur={() => onEmail(fullEmail(email))}
            error={errorFor("email")}
          />
          <PhoneBoxes
            id="fp-phone"
            label="رقم الموبايل المسجّل في الحساب"
            autoComplete="tel-national"
            value={phone}
            onChange={typed("phone", setPhone)}
            error={errorFor("phone")}
          />
          <PasswordInput
            id="fp-password"
            label="كلمة المرور الجديدة"
            autoComplete="new-password"
            value={password}
            onChange={typed("password", setPassword)}
            error={errorFor("password")}
            hint={<p className="text-caption text-mid-gray">6 أحرف على الأقل.</p>}
          />
          <PasswordInput
            id="fp-confirm"
            label="تأكيد كلمة المرور الجديدة"
            autoComplete="new-password"
            value={confirm}
            onChange={typed("confirm", setConfirm)}
            error={errorFor("confirm")}
          />
          {error && (
            <div role="alert">
              <FieldError message={error} />
            </div>
          )}
          <Button type="submit" loading={busy} className="mt-4 w-full">
            إرسال الكود
          </Button>
        </form>
      )}

      <div className="flex flex-col gap-12 border-t border-fog pt-16 text-center text-body-sm">
        <p className="text-balance text-mid-gray">إذا تغيّر رقمك، فاطلب من فريق المنصة تغيير كلمة المرور.</p>
        <Link to="/login" state={state} className="inline-flex min-h-[40px] items-center self-center font-semibold text-brand hover:underline">
          العودة إلى تسجيل الدخول
        </Link>
      </div>
    </div>
  );
}

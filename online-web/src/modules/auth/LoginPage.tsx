import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Button, Field, FieldError } from "@/components/ui";
import { UserPlus } from "@/components/icons";
import { ApiError, errorMessage } from "@/lib/api";
import { AuthShell, PasswordInput } from "./AuthShell";
import { requestDone, RequestNotice, useMyRequest, type RequestState } from "./myRequest";
import { EditReturnedRequest } from "./SignupPageReturned";

/** Students sign up with the part before "@gmail.com" only, and may type the same here. */
function fullEmail(typed: string): string {
  const t = typed.trim();
  return t && !t.includes("@") ? `${t}@gmail.com` : t;
}

export function LoginPage() {
  const { login } = useAuth();
  // The course picked on the landing page, if any: signup opens it too.
  const { state } = useLocation();
  // The request sent from this browser, if any: said before they try, with its email filled in.
  const mine = useMyRequest();
  const [email, setEmail] = useState(mine?.email ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The right password, but the account is still a signup request: waiting for staff, or sent back
  // by them to be corrected. The server's words for it.
  const [refused, setRefused] = useState<{ state: RequestState; why: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setRefused(null);
    setSubmitting(true);
    const address = fullEmail(email);
    setEmail(address);
    try {
      // LoginRoute re-renders with the user and sends them to the home page.
      await login(address, password);
      requestDone(address);
    } catch (err) {
      const { waiting, returned } = err instanceof ApiError ? err.errors : {};
      if (waiting) setRefused({ state: "pending", why: waiting });
      else if (returned) setRefused({ state: "returned", why: returned });
      else setError(errorMessage(err, "تعذّر تسجيل الدخول. حاول مرة أخرى"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <h1 className="mb-32 text-center text-subheading font-bold text-strong">تسجيل الدخول</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-16" noValidate>
        {mine && !refused && <RequestNotice state={mine.state} />}
        <Field
          label="البريد الإلكتروني"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          dir="ltr"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => setEmail(fullEmail(email))}
          required
        />
        <PasswordInput
          id="password"
          label="كلمة المرور"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
        />
        {refused && <RequestNotice state={refused.state} refused={refused.why} />}
        {error && <FieldError message={error} />}
        {refused?.state === "returned" && <EditReturnedRequest email={email} password={password} />}
        <Button type="submit" loading={submitting} disabled={!email.trim() || !password} className="mt-4 w-full">
          دخول
        </Button>
      </form>
      <div className="mt-24 flex flex-wrap items-center justify-between gap-12 rounded-buttons border border-fog bg-pure-white px-16 py-12">
        <span className="text-body-sm text-charcoal">ليس لديك حساب؟</span>
        <Link
          to="/signup"
          state={state}
          className="inline-flex items-center gap-6 text-body-sm font-semibold text-brand hover:underline"
        >
          <UserPlus className="size-[16px]" />
          أنشئ حساباً جديداً
        </Link>
      </div>
    </AuthShell>
  );
}

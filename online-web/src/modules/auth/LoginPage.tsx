import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Button, Field, FieldError } from "@/components/ui";
import { UserPlus } from "@/components/icons";
import { ApiError, errorMessage } from "@/lib/api";
import { AuthShell, PasswordInput } from "./AuthShell";
import { EditReturnedRequest } from "./SignupPageReturned";

export function LoginPage() {
  const { login } = useAuth();
  // The course picked on the landing page, if any: signup opens it too.
  const { state } = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Staff sent this account's signup request back to be corrected.
  const [returned, setReturned] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setReturned(false);
    setSubmitting(true);
    try {
      // LoginRoute re-renders with the user and sends them to the home page.
      await login(email.trim(), password);
    } catch (err) {
      setReturned(err instanceof ApiError && "returned" in err.errors);
      setError(errorMessage(err, "تعذّر تسجيل الدخول. حاول مرة أخرى"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <h1 className="mb-32 text-center text-subheading font-bold text-strong">تسجيل الدخول</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-16" noValidate>
        <Field
          label="البريد الإلكتروني"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          dir="ltr"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <PasswordInput
          id="password"
          label="كلمة المرور"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
        />
        {error && <FieldError message={error} />}
        {returned && <EditReturnedRequest email={email} password={password} />}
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

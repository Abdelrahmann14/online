import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Button, Field, FieldError } from "@/components/ui";
import { CircleCheck, UserPlus } from "@/components/icons";
import { errorMessage } from "@/lib/api";
import { AuthShell, PasswordInput } from "./AuthShell";

const FEATURES = ["محاضرات فيديو مرتّبة لكل صف", "امتحانات بوقت محدد تُصحَّح فوراً", "متابعة درجاتك وتقدّمك"];

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // LoginRoute re-renders with the user and sends them to the home page.
      await login(email.trim(), password);
    } catch (err) {
      setError(errorMessage(err, "تعذّر تسجيل الدخول. حاول مرة أخرى"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="ذاكر، واختبر نفسك، وتابع مستواك خطوة بخطوة"
      aside={
        <ul className="flex flex-col gap-12">
          {FEATURES.map((f) => (
            <li key={f} className="flex items-center gap-10 text-body-sm text-lavender-mist">
              <CircleCheck className="size-[18px] text-lavender-mist" />
              {f}
            </li>
          ))}
        </ul>
      }
    >
      <div className="mb-32 flex flex-col gap-6">
        <h2 className="text-subheading font-bold text-strong">تسجيل الدخول</h2>
      </div>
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
        <Button type="submit" loading={submitting} disabled={!email.trim() || !password} className="mt-4 w-full">
          دخول
        </Button>
      </form>
      <div className="mt-24 flex flex-wrap items-center justify-between gap-12 rounded-buttons border border-fog bg-pure-white px-16 py-12">
        <span className="text-body-sm text-charcoal">ليس لديك حساب؟</span>
        <Link
          to="/signup"
          className="inline-flex items-center gap-6 text-body-sm font-bold text-brand hover:underline"
        >
          <UserPlus className="size-[16px]" />
          أنشئ حساباً جديداً
        </Link>
      </div>
    </AuthShell>
  );
}

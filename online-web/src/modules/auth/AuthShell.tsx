import { useState, type ReactNode } from "react";
import { BrandMark } from "@/components/Brand";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FieldError, FloatField, BackLink } from "@/components/ui";
import { Eye, EyeOff } from "@/components/icons";
import { site } from "@/config/site";

/**
 * Shared frame for login + signup: ink brand panel (desktop only) beside the
 * form column. Keeps both pages visually one product.
 */
export function AuthShell({
  title,
  aside,
  children,
  wide = false,
}: {
  title: string;
  aside: ReactNode;
  children: ReactNode;
  /** Signup's two-column fields need more room than the login form. */
  wide?: boolean;
}) {
  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative isolate hidden overflow-hidden bg-ink p-40 text-on-ink lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:justify-between">
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-[6rem] -end-[2rem] -z-10 select-none font-extrabold leading-none text-transparent opacity-[0.14]"
          style={{ fontSize: "30rem", WebkitTextStroke: "2px var(--color-gold)" }}
        >
          ض
        </span>
        <BrandMark to="/" size="lg" />
        <div className="flex flex-col gap-24">
          <p className="text-caption font-bold text-gold">منصة {site.subject}</p>
          <h1 className="max-w-md text-heading-sm font-extrabold leading-tight text-white">{title}</h1>
          {aside}
        </div>
        <span className="text-caption text-lavender-mist/60">
          © <span className="font-numeric">{new Date().getFullYear()}</span> {site.name}
        </span>
      </aside>

      <main className="flex min-w-0 flex-col px-16 py-24 sm:px-24">
        <div className="flex items-center justify-between gap-8">
          <BackLink to="/" label="الصفحة الرئيسية" />
          <ThemeToggle className="flex size-[36px] items-center justify-center rounded-buttons text-mid-gray transition hover:bg-purple-haze hover:text-brand" />
        </div>
        <div className="flex flex-1 items-center justify-center py-24">
          <div className={`auth-form w-full ${wide ? "max-w-[34rem] lg:max-w-[42rem]" : "max-w-[30rem]"} animate-fade-in-up`}>
            {/* Phones/tablets have no brand panel: the face logo leads the form. */}
            <div className="mb-24 flex justify-center lg:hidden">
              <BrandMark tone="light" size="xl" to="/" />
            </div>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

/** Password input with a show/hide toggle, styled like `Field`. */
export function PasswordInput({
  id,
  label,
  value,
  onChange,
  onBlur,
  autoComplete,
  error,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  autoComplete: "current-password" | "new-password";
  error?: string;
  hint?: ReactNode;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <FloatField label={label} htmlFor={id} invalid={!!error}>
        <input
          id={id}
          name={id}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder=" "
          aria-invalid={error ? true : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          dir="ltr"
          className="field-box pl-[44px] text-left"
        />
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
          aria-pressed={show}
          className="absolute bottom-0 left-0 top-[20px] z-[2] flex w-[44px] items-center justify-center text-steel transition hover:text-brand"
        >
          {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
        </button>
      </FloatField>
      {error ? <FieldError message={error} /> : hint && <div id={`${id}-hint`}>{hint}</div>}
    </div>
  );
}

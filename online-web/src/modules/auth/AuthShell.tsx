import { useState, type ReactNode } from "react";
import { BrandMark } from "@/components/Brand";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FieldError, FloatField, BackLink } from "@/components/ui";
import { Eye, EyeOff } from "@/components/icons";
import { site } from "@/config/site";

/**
 * Shared frame for login + signup: the teacher's portrait beside the form, or in
 * a strip above it on phones. Keeps both pages visually one product.
 */
export function AuthShell({
  children,
  wide = false,
}: {
  children: ReactNode;
  /** Signup's two-column fields need more room than the login form. */
  wide?: boolean;
}) {
  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="wave-edge relative isolate -me-[20px] hidden overflow-hidden bg-ink lg:sticky lg:top-0 lg:block lg:h-screen">
        <TeacherPortrait />
      </aside>

      <main className="relative flex min-w-0 flex-col px-16 py-24 sm:px-24">
        {/* Phones and tablets: the same teacher in a strip on top of the form. */}
        <div className="wave-bottom relative isolate -mx-16 -mt-24 h-[18.25rem] shrink-0 overflow-hidden bg-ink sm:-mx-24 lg:hidden">
          <TeacherPortrait className="bottom-[4px] w-[16.5rem]" />
        </div>
        <div className="flex items-center justify-between gap-8 max-lg:absolute max-lg:inset-x-16 max-lg:top-16 sm:max-lg:inset-x-24">
          <BackLink to="/" label="الصفحة الرئيسية" />
          <ThemeToggle className="flex size-[36px] items-center justify-center rounded-buttons text-mid-gray transition max-lg:text-lavender-mist/80 hover:bg-purple-haze hover:text-brand" />
        </div>
        <div className="flex flex-1 items-center justify-center py-24">
          <div className={`auth-form w-full ${wide ? "max-w-[34rem] lg:max-w-[42rem]" : "max-w-[30rem]"} animate-fade-in-up`}>
            <div className="mb-16 flex justify-center max-lg:hidden">
              <BrandMark tone="light" size="xl" to="/" />
            </div>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

/** The teacher, standing on the panel's bottom edge, in front of a «shamsa»: the
 *  medallion of Arabic manuscripts, with the alphabet turning slowly around his
 *  head and big quiet letters on the wall behind. Everything is placed relative
 *  to the photo, centred on the face, so it stays behind it at every size. */
function TeacherPortrait({ className = "bottom-0 w-[min(112%,97vh)]" }: { className?: string }) {
  return (
    // 97vh of width = about 72% of the panel's height, so the head never gets cut.
    <div
      aria-hidden
      className={`pointer-events-none absolute left-1/2 -z-10 aspect-[1402/1152] -translate-x-1/2 select-none ${className}`}
    >
      <div className="absolute left-[53.5%] top-[23%] aspect-square w-[132%] -translate-x-1/2 -translate-y-1/2">
        <span className="shamsa-glow absolute inset-0" />
        <span className="shamsa-layer shamsa-wall absolute inset-0" />
        <span className="shamsa-layer shamsa-petals absolute inset-0" />
        <span className="absolute inset-[22.1%] rounded-full bg-ink" />
        <span className="shamsa-disc absolute inset-[31%] rounded-full" />
        <span className="shamsa-layer shamsa-lines absolute inset-0" />
        <span className="shamsa-layer shamsa-alphabet absolute inset-0" />
      </div>
      <img src={site.portraitImage} alt="" loading="lazy" className="relative size-full" />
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

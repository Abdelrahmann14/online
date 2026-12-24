import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { LayoutDashboard, UserPlus } from "@/components/icons";

/** Landing content width (header and footer use the same). */
export const WRAP = "mx-auto max-w-[80rem]";

const BTN =
  "inline-flex min-h-[52px] items-center justify-center gap-10 rounded-buttons px-24 text-body font-bold transition-colors";

/** The page's one primary action: create an account, or open the account when
 *  already signed in. */
export function AccountButton({ children }: { children?: ReactNode }) {
  const { user, isAdmin } = useAuth();
  const Icon = user ? LayoutDashboard : UserPlus;
  return (
    <Link
      to={user ? (isAdmin ? "/admin" : "/user") : "/signup"}
      className={`${BTN} bg-gold text-ink hover:bg-white`}
    >
      <Icon className="size-[20px]" />
      {children ?? (user ? "افتح حسابك" : "أنشئ حسابك")}
    </Link>
  );
}

/** Secondary "log in" action on the dark surfaces; nothing when signed in. */
export function LoginButton({ children = "تسجيل الدخول" }: { children?: ReactNode }) {
  const { user } = useAuth();
  if (user) return null;
  return (
    <Link to="/login" className={`${BTN} border border-white/35 text-white hover:border-white hover:bg-white hover:text-aubergine`}>
      {children}
    </Link>
  );
}

/** Signature: "ض", the letter Arabic is named after (لغة الضاد), as a thin gold outline. */
export function Dad({ className, ...rest }: { className: string; "data-dad"?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 100 110" className={`pointer-events-none absolute select-none overflow-visible ${className}`}>
      <text
        {...rest}
        x="50"
        y="92"
        textAnchor="middle"
        fontSize="100"
        fontWeight="800"
        fill="none"
        stroke="var(--color-gold)"
        strokeWidth="0.4"
        strokeDasharray="900"
        opacity="0.28"
      >
        ض
      </text>
    </svg>
  );
}

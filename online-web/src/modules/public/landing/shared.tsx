import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { LayoutDashboard, UserPlus } from "@/components/icons";

/** Landing content width (header and footer use the same): nearly the whole
 *  screen from laptops up, with side margins that grow with it. Phones and
 *  tablets set their own padding next to it. */
export const WRAP = "mx-auto max-w-[130rem] lg:px-[min(5vw,6rem)]";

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

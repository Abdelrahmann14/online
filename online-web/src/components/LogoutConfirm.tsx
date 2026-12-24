import { useState } from "react";
import { useAuth } from "@/auth/AuthContext";
import { ConfirmDialog } from "@/components/ui";

/** Signing out always asks first. `ask` opens the dialog; render `dialog`
 *  once, outside anything that unmounts on click (menus). */
export function useLogoutConfirm() {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const dialog = (
    <ConfirmDialog
      open={open}
      onClose={() => setOpen(false)}
      onConfirm={logout}
      title="تسجيل الخروج"
      message="هل تريد تسجيل الخروج؟ ستحتاج إلى البريد الإلكتروني وكلمة المرور للدخول مرة أخرى."
      confirmLabel="تسجيل الخروج"
      danger
    />
  );
  return { ask: () => setOpen(true), dialog };
}

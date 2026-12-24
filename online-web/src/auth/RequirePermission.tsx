import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";

/** Gates one admin page on the permission its sidebar link needs (an array
 *  means "any of these"); without it the staff member goes back to /admin,
 *  which opens the first page they may see. UI only: the server enforces. */
export function RequirePermission({ perm, children }: { perm: string | string[]; children: ReactNode }) {
  const { hasPermission } = useAuth();
  const ok = Array.isArray(perm) ? perm.some(hasPermission) : hasPermission(perm);
  if (!ok) return <Navigate to="/admin" replace />;
  return <>{children}</>;
}

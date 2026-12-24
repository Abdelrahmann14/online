import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "./AuthContext";
import { ErrorState, Loader } from "@/components/ui";

/** Requires any authenticated user; sends anonymous callers to /login. */
export function Protected({ children }: { children: ReactNode }) {
  const { user, loading, restoreError } = useAuth();
  const location = useLocation();
  if (loading) return <Loader />;
  if (!user && restoreError) return <RestoreFailed />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

/** Requires a staff role. Students are bounced to their own area. Real
 *  enforcement is server-side; this only gates the UI subtree. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, loading, isAdmin, restoreError } = useAuth();
  const location = useLocation();
  if (loading) return <Loader />;
  if (!user && restoreError) return <RestoreFailed />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!isAdmin) return <Navigate to="/user" replace />;
  return <>{children}</>;
}

/** The saved session could not be checked (no connection, or the server is
 *  restarting): still signed in, the student tries again from here. */
function RestoreFailed() {
  const { restoreError, retryRestore } = useAuth();
  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-16">
      <div className="w-full max-w-md animate-fade-in-up">
        <ErrorState message="تعذّر الاتصال" error={restoreError} onRetry={retryRestore} />
      </div>
    </div>
  );
}

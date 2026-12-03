import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { CrestIcon } from "../ui/Icons";

function SessionLoadingScreen() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex min-h-[55vh] max-w-md flex-col items-center justify-center gap-4 text-center"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-[var(--border-ornate)] bg-[var(--bg-surface)] text-[var(--accent-gold)] shadow-[var(--shadow-folio)]">
        <CrestIcon className="h-7 w-7 animate-pulse" />
      </div>
      <div className="space-y-1">
        <p className="font-display text-lg font-semibold text-[var(--text-primary)]">
          Unsealing the Guild Ledger…
        </p>
        <p className="text-xs text-[var(--text-muted)]">
          Verifying your adventurer session.
        </p>
      </div>
    </div>
  );
}

export function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "loading") return <SessionLoadingScreen />;
  if (status === "unauthenticated") {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

export function GuestOnlyRoute() {
  const { status } = useAuth();

  if (status === "loading") return <SessionLoadingScreen />;
  if (status === "authenticated") {
    return <Navigate to="/app" replace />;
  }
  return <Outlet />;
}

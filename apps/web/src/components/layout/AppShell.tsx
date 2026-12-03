import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { Button } from "../ui/Button";
import { CrestIcon } from "../ui/Icons";
import { ThemeSwitcher } from "../ui/ThemeSwitcher";

const AUTH_NAV_LINKS = [
  { to: "/app", label: "Dashboard" },
  { to: "/quests", label: "Quest Journal" },
  { to: "/character", label: "Character" },
  { to: "/achievements", label: "Achievements" },
  { to: "/statistics", label: "Statistics" },
  { to: "/settings", label: "Settings" },
] as const;

export function AppShell({
  apiOnline,
  apiChecking,
  children,
}: {
  apiOnline?: boolean;
  apiChecking?: boolean;
  children: ReactNode;
}) {
  const { status, user, logout } = useAuth();

  return (
    <div className="journal-canvas flex min-h-screen flex-col text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-[var(--text-primary)] no-underline"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-ornate)] bg-[var(--bg-surface)] text-[var(--accent-gold)]">
              <CrestIcon className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <span className="font-display block text-base font-bold tracking-wide text-[var(--accent-gold)]">
                Habit RPG
              </span>
              <span className="hidden text-[11px] text-[var(--text-muted)] sm:block">
                Your Life. Your Adventure.
              </span>
            </div>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-3">
            <span
              role="status"
              className="hidden items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1 text-xs text-[var(--text-secondary)] md:inline-flex"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  apiChecking
                    ? "bg-[var(--accent-gold)]"
                    : apiOnline
                      ? "bg-[var(--accent-emerald)]"
                      : "bg-[var(--text-muted)]"
                }`}
                aria-hidden="true"
              />
              <span>
                {apiChecking
                  ? "Checking Guild Hall…"
                  : apiOnline
                    ? "Guild Hall Online"
                    : "Guild Hall Offline"}
              </span>
            </span>

            {status === "authenticated" && user ? (
              <>
                <Link
                  to="/app"
                  className="rounded px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Guild Hall
                </Link>
                <Button size="sm" variant="ghost" onClick={() => void logout()}>
                  Sign Out
                </Button>
              </>
            ) : status === "unauthenticated" ? (
              <>
                <Link
                  to="/login"
                  className="rounded px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="rounded-md border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold-ink)] hover:brightness-105"
                >
                  Join Guild
                </Link>
              </>
            ) : null}

            <ThemeSwitcher />
          </nav>
        </div>

        {status === "authenticated" && user && (
          <nav
            aria-label="Guild Navigation"
            className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/80"
          >
            <div className="mx-auto flex max-w-5xl items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
              {AUTH_NAV_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-[var(--bg-elevated)] text-[var(--accent-gold)] border border-[var(--border-ornate)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-[var(--text-muted)] sm:flex-row sm:px-6">
          <span>Habit RPG — Adventurer&apos;s Journal</span>
          <span>Dark Fantasy · Light Fantasy · System</span>
        </div>
      </footer>
    </div>
  );
}

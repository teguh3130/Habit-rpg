import type { ReactNode } from "react";
import type { Theme } from "@habit-rpg/shared";
import { useTheme } from "../../theme/ThemeProvider";
import { MonitorIcon, MoonIcon, SunIcon } from "./Icons";

const OPTIONS: Array<{ value: Theme; label: string; shortLabel: string; icon: ReactNode }> = [
  { value: "dark-fantasy", label: "Dark Fantasy", shortLabel: "Dark", icon: <MoonIcon className="h-3.5 w-3.5" /> },
  { value: "light-fantasy", label: "Light Fantasy", shortLabel: "Light", icon: <SunIcon className="h-3.5 w-3.5" /> },
  { value: "system", label: "System Preference", shortLabel: "System", icon: <MonitorIcon className="h-3.5 w-3.5" /> },
];

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5"
    >
      {OPTIONS.map((opt) => {
        const active = theme === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            title={opt.label}
            onClick={() => setTheme(opt.value)}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
              active
                ? "bg-[var(--bg-surface)] text-[var(--accent-gold)] border border-[var(--border-ornate)]/70"
                : "text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)]"
            }`}
          >
            {opt.icon}
            <span className="hidden sm:inline">{opt.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

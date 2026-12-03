import type { ReactNode } from "react";

type Tone = "gold" | "emerald" | "arcane" | "neutral";

const TONES: Record<Tone, string> = {
  gold: "bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] border-[var(--accent-gold)]/35",
  emerald: "bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] border-[var(--accent-emerald)]/35",
  arcane: "bg-[var(--accent-arcane-soft)] text-[var(--accent-arcane)] border-[var(--accent-arcane)]/35",
  neutral: "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium tracking-wide ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

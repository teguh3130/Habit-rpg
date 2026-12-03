import type { ReactNode } from "react";

type PanelVariant = "folio" | "elevated" | "inset";

const VARIANT_CLASSES: Record<PanelVariant, string> = {
  folio: "bg-[var(--bg-surface)] border-[var(--border-ornate)]/70 shadow-[var(--shadow-folio)]",
  elevated: "bg-[var(--bg-elevated)] border-[var(--border-subtle)]",
  inset: "bg-[var(--bg-inset)] border-[var(--border-subtle)]",
};

export interface PanelProps {
  variant?: PanelVariant;
  eyebrow?: string;
  title?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Panel({
  variant = "folio",
  eyebrow,
  title,
  headerRight,
  children,
  className = "",
}: PanelProps) {
  return (
    <section
      className={`rounded-lg border p-5 sm:p-6 ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {(eyebrow || title || headerRight) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div>
            {eyebrow && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
                {eyebrow}
              </p>
            )}
            {title && (
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {title}
              </h2>
            )}
          </div>
          {headerRight}
        </header>
      )}
      {children}
    </section>
  );
}

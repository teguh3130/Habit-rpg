type Tone = "emerald" | "gold" | "arcane";

const FILLS: Record<Tone, string> = {
  emerald: "bg-[var(--accent-emerald)]",
  gold: "bg-[var(--accent-gold)]",
  arcane: "bg-[var(--accent-arcane)]",
};

export interface ProgressBarProps {
  value: number;
  max: number;
  label: string;
  tone?: Tone;
  valueLabel?: string;
}

export function ProgressBar({
  value,
  max,
  label,
  tone = "emerald",
  valueLabel,
}: ProgressBarProps) {
  const safeMax = Math.max(1, max);
  const clamped = Math.min(safeMax, Math.max(0, value));
  const pct = Math.round((clamped / safeMax) * 100);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
        <span className="tabular-nums font-semibold text-[var(--text-primary)]">
          {valueLabel ?? `${clamped} / ${safeMax}`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)]"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${FILLS[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

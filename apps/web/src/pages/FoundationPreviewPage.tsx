import { useState } from "react";
import { levelFromTotalXp } from "@habit-rpg/shared";
import { useTheme } from "../theme/ThemeProvider";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import {
  CrestIcon,
  FlameIcon,
  OrnateDivider,
  ScrollIcon,
  SparkIcon,
} from "../components/ui/Icons";
import { Input } from "../components/ui/Input";
import { Panel } from "../components/ui/Panel";
import { ProgressBar } from "../components/ui/ProgressBar";

const SAMPLE_XP = 340;
const SAMPLE_LEVEL = levelFromTotalXp(SAMPLE_XP);

const SWATCHES = [
  { name: "Canvas", varName: "--bg-canvas" },
  { name: "Surface", varName: "--bg-surface" },
  { name: "Gold", varName: "--accent-gold" },
  { name: "Emerald", varName: "--accent-emerald" },
  { name: "Arcane", varName: "--accent-arcane" },
] as const;

export function FoundationPreviewPage() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [sampleTitle, setSampleTitle] = useState("Study TypeScript for 45 minutes");

  return (
    <div className="flex flex-col gap-8">
      {/* Hero */}
      <section className="rounded-lg border border-[var(--border-ornate)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-folio)] sm:p-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="gold">
                <CrestIcon className="h-3.5 w-3.5" />
                Adventurer&apos;s Journal
              </Badge>
              <Badge tone="arcane">Phase 7A · Design Foundation</Badge>
            </div>
            <h1 className="font-display text-3xl font-bold tracking-wide text-[var(--text-primary)] sm:text-4xl">
              Your Life. Your Adventure.
            </h1>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Design tokens, typography, and reusable primitives for Habit RPG. Switch between{" "}
              <strong className="font-medium text-[var(--text-primary)]">Dark Fantasy</strong>,{" "}
              <strong className="font-medium text-[var(--text-primary)]">Light Fantasy</strong>, and{" "}
              <strong className="font-medium text-[var(--text-primary)]">System Preference</strong>{" "}
              with zero theme flash.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button
              variant={resolvedTheme === "dark-fantasy" ? "primary" : "secondary"}
              onClick={() => setTheme("dark-fantasy")}
            >
              Dark Fantasy
            </Button>
            <Button
              variant={resolvedTheme === "light-fantasy" ? "primary" : "secondary"}
              onClick={() => setTheme("light-fantasy")}
            >
              Light Fantasy
            </Button>
          </div>
        </div>

        <OrnateDivider className="my-6" />

        {/* Palette & typography strip */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {SWATCHES.map((s) => (
              <div key={s.name} className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span
                  className="h-5 w-5 rounded border border-[var(--border-subtle)]"
                  style={{ backgroundColor: `var(${s.varName})` }}
                  aria-hidden="true"
                />
                <span>{s.name}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Active preference: <code className="text-[var(--text-primary)]">{theme}</code> (resolved:{" "}
            <code className="text-[var(--accent-gold)]">{resolvedTheme}</code>)
          </p>
        </div>
      </section>

      {/* Two-column journal preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Character folio preview */}
        <Panel
          className="lg:col-span-5"
          eyebrow="Character Folio (Preview)"
          title="Aria the Pathfinder"
          headerRight={<Badge tone="gold">Level {SAMPLE_LEVEL.level}</Badge>}
        >
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-[var(--border-ornate)] bg-[var(--bg-surface)] text-[var(--accent-gold)]">
                <CrestIcon className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--text-primary)]">Novice Adventurer</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Total XP: <span className="tabular-nums font-medium">{SAMPLE_XP}</span>
                </p>
              </div>
              <Badge tone="emerald">
                <FlameIcon className="h-3.5 w-3.5" />
                <span className="tabular-nums">5d</span>
              </Badge>
            </div>

            <ProgressBar
              label="Level Progress"
              value={SAMPLE_LEVEL.xpIntoLevel}
              max={SAMPLE_LEVEL.xpForNext}
              valueLabel={`${SAMPLE_LEVEL.xpIntoLevel} / ${SAMPLE_LEVEL.xpForNext} XP`}
              tone="emerald"
            />

            <ProgressBar
              label="Daily Streak Target"
              value={2}
              max={3}
              valueLabel="2 / 3 Dailies"
              tone="gold"
            />
          </div>
        </Panel>

        {/* Right: Quest Ledger & Form primitives preview */}
        <Panel
          className="lg:col-span-7"
          eyebrow="Quest Ledger (Preview)"
          title="UI Primitives Showcase"
          headerRight={
            <Badge tone="arcane">
              <SparkIcon className="h-3.5 w-3.5" />
              Sample Layout
            </Badge>
          }
        >
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ScrollIcon className="h-4 w-4 text-[var(--accent-gold)]" />
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {sampleTitle || "Untitled Quest"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="emerald">Daily</Badge>
                  <Badge tone="neutral">Learning</Badge>
                  <Badge tone="gold">+30 XP</Badge>
                </div>
              </div>
              <Button size="sm" variant="secondary" disabled>
                Complete (Phase 7B+)
              </Button>
            </div>

            <Input
              label="Sample Quest Title Input"
              value={sampleTitle}
              onChange={(e) => setSampleTitle(e.target.value)}
              hint="Interactive preview of the Input primitive with focus ring and accessible contrast."
            />

            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm">Primary Action</Button>
              <Button variant="secondary" size="sm">Secondary</Button>
              <Button variant="ghost" size="sm">Ghost</Button>
              <Button variant="danger" size="sm">Archive</Button>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}

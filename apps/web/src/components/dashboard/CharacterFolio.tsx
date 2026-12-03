import type { CharacterDto } from "@habit-rpg/shared";
import { Badge } from "../ui/Badge";
import { CrestIcon } from "../ui/Icons";
import { Panel } from "../ui/Panel";
import { ProgressBar } from "../ui/ProgressBar";

const AVATAR_LABELS: Record<string, string> = {
  avatar_wanderer: "Wanderer",
  avatar_scholar: "Scholar",
  avatar_ranger: "Ranger",
};

const TITLE_LABELS: Record<string, string> = {
  title_novice: "Novice Adventurer",
  title_pathfinder: "Pathfinder",
  title_guildmaster: "Guildmaster",
};

export function CharacterFolio({
  character,
  isLoading,
  isError,
  onRetry,
}: {
  character?: CharacterDto;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  return (
    <Panel
      eyebrow="Character Folio"
      title={character?.characterName ?? "Adventurer"}
      headerRight={
        character ? (
          <Badge tone="gold">
            <span className="tabular-nums">Level {character.level}</span>
          </Badge>
        ) : null
      }
    >
      {isLoading ? (
        <div className="space-y-3 py-2 text-sm text-[var(--text-muted)]">
          <p>Loading character folio…</p>
        </div>
      ) : isError || !character ? (
        <div className="space-y-3 text-sm">
          <p className="text-[var(--accent-crimson)]">
            Could not load character progression.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline cursor-pointer"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-[var(--border-ornate)] bg-[var(--bg-surface)] text-[var(--accent-gold)]">
              <CrestIcon className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {character.titleId ? (TITLE_LABELS[character.titleId] ?? character.titleId) : "Unclaimed Title"}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Avatar:{" "}
                <span className="text-[var(--text-primary)]">
                  {character.avatarId ? (AVATAR_LABELS[character.avatarId] ?? character.avatarId) : "Default Crest"}
                </span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Total XP</p>
              <p className="tabular-nums text-base font-bold text-[var(--accent-gold)]">
                {character.totalXp}
              </p>
            </div>
          </div>

          <ProgressBar
            label="XP to Next Level"
            value={character.currentLevelXp}
            max={character.nextLevelXp}
            valueLabel={`${character.currentLevelXp} / ${character.nextLevelXp} XP (${character.nextLevelXp - character.currentLevelXp} left)`}
            tone="emerald"
          />
        </div>
      )}
    </Panel>
  );
}

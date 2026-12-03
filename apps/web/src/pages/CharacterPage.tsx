import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  COSMETIC_SLOTS,
  COSMETIC_TYPES,
  updateCharacterSchema,
  type CosmeticItemDto,
  type CosmeticSlot,
  type CosmeticType,
  type EquipCosmeticInput,
} from "@habit-rpg/shared";
import { useAuth } from "../auth/AuthContext";
import {
  COSMETIC_SLOT_LABELS,
  COSMETIC_TYPE_LABELS,
  COSMETIC_TYPE_TO_SLOT,
} from "../components/character/cosmeticMeta";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { CrestIcon, SparkIcon } from "../components/ui/Icons";
import { Input } from "../components/ui/Input";
import { Panel } from "../components/ui/Panel";
import { ProgressBar } from "../components/ui/ProgressBar";
import { api } from "../lib/api";

export function CharacterPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [typeFilter, setTypeFilter] = useState<"ALL" | CosmeticType>("ALL");
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const characterQuery = useQuery({
    queryKey: ["character", "me"],
    queryFn: () => api.getCharacterMe(),
    enabled: Boolean(user),
  });

  const cosmeticsQuery = useQuery({
    queryKey: ["cosmetics", "all"],
    queryFn: () => api.getCosmetics(),
    enabled: Boolean(user),
  });

  const myCosmeticsQuery = useQuery({
    queryKey: ["cosmetics", "me"],
    queryFn: () => api.getMyCosmetics(),
    enabled: Boolean(user),
  });

  const renameMutation = useMutation({
    mutationFn: (characterName: string) => api.updateCharacterMe({ characterName }),
    onMutate: () => {
      setNameError(null);
      setFeedback(null);
      setActionError(null);
    },
    onSuccess: async (updated) => {
      setEditingName(false);
      setFeedback(`Character renamed to "${updated.characterName}".`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["character"] }),
        queryClient.invalidateQueries({ queryKey: ["statistics"] }),
      ]);
    },
    onError: (err) => {
      setNameError(err instanceof Error ? err.message : "Could not rename character.");
    },
  });

  const equipMutation = useMutation({
    mutationFn: (input: EquipCosmeticInput) => api.equipCosmetic(input),
    onMutate: () => {
      setFeedback(null);
      setActionError(null);
    },
    onSuccess: async (_res, vars) => {
      setFeedback(
        vars.code === null
          ? `Unequipped ${COSMETIC_SLOT_LABELS[vars.slot].toLowerCase()}.`
          : `Equipped cosmetic in ${COSMETIC_SLOT_LABELS[vars.slot].toLowerCase()}.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["character"] }),
        queryClient.invalidateQueries({ queryKey: ["cosmetics"] }),
      ]);
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not update equipment.",
      );
    },
  });

  const allItems = cosmeticsQuery.data?.items ?? [];
  const itemByCode = useMemo(
    () => new Map(allItems.map((i) => [i.code, i])),
    [allItems],
  );

  const unlockedCodeSet = useMemo(() => {
    const owned = myCosmeticsQuery.data?.items ?? [];
    return new Set(owned.map((i) => i.code));
  }, [myCosmeticsQuery.data?.items]);

  const character = characterQuery.data;
  const equipped = myCosmeticsQuery.data?.equipped ?? (character
    ? {
        avatarId: character.avatarId,
        frameId: character.frameId,
        titleId: character.titleId,
        badgeId: character.badgeId,
        decorationId: character.decorationId,
      }
    : null);

  const filteredItems = useMemo(() => {
    const source =
      allItems.length > 0 ? allItems : (myCosmeticsQuery.data?.items ?? []);
    if (typeFilter === "ALL") return source;
    return source.filter((item) => item.itemType === typeFilter);
  }, [allItems, myCosmeticsQuery.data?.items, typeFilter]);

  if (!user) return null;

  const slotValue = (slot: CosmeticSlot): string | null => {
    if (!equipped) return null;
    switch (slot) {
      case "avatar":
        return equipped.avatarId;
      case "frame":
        return equipped.frameId;
      case "title":
        return equipped.titleId;
      case "badge":
        return equipped.badgeId;
      case "decoration":
        return equipped.decorationId;
    }
  };

  const handleRenameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (renameMutation.isPending) return;
    const parsed = updateCharacterSchema.safeParse({ characterName: nameInput });
    if (!parsed.success) {
      setNameError(parsed.error.issues[0]?.message ?? "Invalid character name.");
      return;
    }
    if (parsed.data.characterName) {
      renameMutation.mutate(parsed.data.characterName);
    }
  };

  const handleEquip = (item: CosmeticItemDto) => {
    if (equipMutation.isPending) return;
    const slot = COSMETIC_TYPE_TO_SLOT[item.itemType];
    equipMutation.mutate({ slot, code: item.equipped ? null : item.code });
  };

  const handleUnequipSlot = (slot: CosmeticSlot) => {
    if (equipMutation.isPending) return;
    equipMutation.mutate({ slot, code: null });
  };

  const equippedTitleCode = equipped?.titleId ?? null;
  const equippedTitleName = equippedTitleCode
    ? (itemByCode.get(equippedTitleCode)?.name ?? equippedTitleCode)
    : "Unclaimed Title";

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border-ornate)] bg-[var(--bg-elevated)] p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
          Guild Registry
        </p>
        <h1 className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
          Character Folio &amp; Armory
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Inspect your adventurer&apos;s progression and equip unlocked guild cosmetics.
        </p>
      </section>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-md border border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] px-4 py-3 text-sm text-[var(--accent-emerald)]"
        >
          <span className="flex items-center gap-2">
            <SparkIcon className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer text-xs underline-offset-2 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson-soft)] px-4 py-3 text-sm text-[var(--accent-crimson)]"
        >
          {actionError}
        </div>
      )}

      {/* Character Folio Sheet */}
      <Panel
        eyebrow="Character Sheet"
        title={character?.characterName ?? "Adventurer"}
        headerRight={
          character ? (
            <div className="flex items-center gap-2">
              <Badge tone="gold">
                <span className="tabular-nums">Level {character.level}</span>
              </Badge>
              {!editingName && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setNameInput(character.characterName);
                    setNameError(null);
                    setEditingName(true);
                  }}
                >
                  Rename
                </Button>
              )}
            </div>
          ) : null
        }
      >
        {characterQuery.isLoading ? (
          <p className="py-4 text-sm text-[var(--text-muted)]">
            Unrolling character folio…
          </p>
        ) : characterQuery.isError || !character ? (
          <div className="space-y-3 py-2 text-sm">
            <p className="text-[var(--accent-crimson)]">
              Could not load character folio.
            </p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void characterQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {editingName && (
              <form
                onSubmit={handleRenameSubmit}
                className="flex flex-col gap-3 rounded-md border border-[var(--border-ornate)] bg-[var(--bg-inset)] p-4 sm:flex-row sm:items-end"
                noValidate
              >
                <div className="flex-1">
                  <Input
                    label="Character Name"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    error={nameError ?? undefined}
                    required
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={renameMutation.isPending}
                    onClick={() => setEditingName(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={renameMutation.isPending}
                  >
                    {renameMutation.isPending ? "Saving…" : "Save Name"}
                  </Button>
                </div>
              </form>
            )}

            <div className="grid gap-6 md:grid-cols-3">
              {/* Ornate Portrait Frame */}
              <div className="flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-[var(--border-ornate)] bg-[var(--bg-inset)] p-5 text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[var(--accent-gold)] bg-[var(--bg-surface)] text-[var(--accent-gold)]">
                  <CrestIcon className="h-10 w-10" />
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-[var(--text-primary)]">
                    {character.characterName}
                  </p>
                  <p className="text-xs font-medium text-[var(--accent-gold)]">
                    {equippedTitleName}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 text-xs">
                  <Badge tone="gold">
                    <span className="tabular-nums">{character.totalXp} Total XP</span>
                  </Badge>
                </div>
              </div>

              {/* Progression & Equipped Slots */}
              <div className="space-y-5 md:col-span-2">
                <ProgressBar
                  label={`Level ${character.level} Progression`}
                  value={character.currentLevelXp}
                  max={character.nextLevelXp}
                  valueLabel={`${character.currentLevelXp} / ${character.nextLevelXp} XP`}
                  tone="emerald"
                />

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Equipped Loadout
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {COSMETIC_SLOTS.map((slot) => {
                      const code = slotValue(slot);
                      const resolved = code ? itemByCode.get(code) : null;
                      return (
                        <div
                          key={slot}
                          className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              {COSMETIC_SLOT_LABELS[slot]}
                            </p>
                            <p className="truncate font-medium text-[var(--text-primary)]">
                              {resolved ? resolved.name : (code ?? "Empty")}
                            </p>
                          </div>
                          {code && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={equipMutation.isPending}
                              onClick={() => handleUnequipSlot(slot)}
                            >
                              Unequip
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Panel>

      {/* Cosmetic Inventory */}
      <Panel
        eyebrow="Guild Collection"
        title="Cosmetic Inventory"
        headerRight={
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {unlockedCodeSet.size} / {allItems.length} Unlocked
          </span>
        }
      >
        <div
          className="mb-4 flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Cosmetic Type Filter"
        >
          <button
            type="button"
            aria-pressed={typeFilter === "ALL"}
            onClick={() => setTypeFilter("ALL")}
            className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              typeFilter === "ALL"
                ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            All Items
          </button>
          {COSMETIC_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={typeFilter === t}
              onClick={() => setTypeFilter(t)}
              className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                typeFilter === t
                  ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {COSMETIC_TYPE_LABELS[t]}
            </button>
          ))}
        </div>

        {cosmeticsQuery.isLoading || myCosmeticsQuery.isLoading ? (
          <p className="py-4 text-sm text-[var(--text-muted)]">
            Opening guild armory…
          </p>
        ) : cosmeticsQuery.isError || myCosmeticsQuery.isError ? (
          <div className="space-y-3 py-2 text-sm">
            <p className="text-[var(--accent-crimson)]">
              Could not load cosmetic inventory.
            </p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void cosmeticsQuery.refetch();
                void myCosmeticsQuery.refetch();
              }}
            >
              Retry
            </Button>
          </div>
        ) : filteredItems.length === 0 ? (
          <p className="py-4 text-sm text-[var(--text-muted)]">
            No cosmetic items found for this category.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {filteredItems.map((item) => {
              const slot = COSMETIC_TYPE_TO_SLOT[item.itemType];
              const isOwned = item.unlocked || unlockedCodeSet.has(item.code);
              const levelMet = !character || character.level >= item.requiredLevel;
              const canEquip = isOwned && levelMet;
              const isPendingThis =
                equipMutation.isPending &&
                equipMutation.variables?.slot === slot &&
                (equipMutation.variables?.code === item.code ||
                  (item.equipped && equipMutation.variables?.code === null));

              return (
                <article
                  key={item.id}
                  className={`flex flex-col justify-between gap-3 rounded-lg border p-4 ${
                    item.equipped
                      ? "border-[var(--accent-gold)] bg-[var(--bg-surface)]"
                      : isOwned
                        ? "border-[var(--border-subtle)] bg-[var(--bg-inset)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-inset)] opacity-80"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="arcane">
                        {COSMETIC_TYPE_LABELS[item.itemType]}
                      </Badge>
                      <Badge tone="neutral">{COSMETIC_SLOT_LABELS[slot]}</Badge>
                      <Badge tone="neutral">Req. Lv {item.requiredLevel}</Badge>
                      {item.equipped ? (
                        <Badge tone="gold">Equipped</Badge>
                      ) : isOwned ? (
                        <Badge tone="emerald">Unlocked</Badge>
                      ) : (
                        <Badge tone="neutral">Locked</Badge>
                      )}
                    </div>

                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-gold)]">
                        <CrestIcon className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                          {item.name}
                        </h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
                    <span className="text-[var(--text-muted)]">
                      {!isOwned
                        ? !levelMet
                          ? `Unlocks at Level ${item.requiredLevel}`
                          : "Unlock via guild milestone"
                        : item.equipped
                          ? `Active in ${COSMETIC_SLOT_LABELS[slot]}`
                          : "Ready to equip"}
                    </span>

                    {item.equipped ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={equipMutation.isPending}
                        onClick={() => handleEquip(item)}
                      >
                        {isPendingThis ? "Updating…" : "Unequip"}
                      </Button>
                    ) : canEquip ? (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={equipMutation.isPending}
                        onClick={() => handleEquip(item)}
                      >
                        {isPendingThis ? "Equipping…" : "Equip"}
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" disabled>
                        Locked
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}

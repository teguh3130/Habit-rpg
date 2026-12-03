import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  DAILY_STREAK_TARGET_MAX,
  THEMES,
  isValidTimeZone,
  updateProfileSchema,
  type Theme,
  type UpdateProfileInput,
} from "@habit-rpg/shared";
import { useAuth } from "../auth/AuthContext";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { MoonIcon, SparkIcon, SunIcon } from "../components/ui/Icons";
import { Input } from "../components/ui/Input";
import { Panel } from "../components/ui/Panel";
import { api } from "../lib/api";
import { useTheme } from "../theme/ThemeProvider";

const COMMON_TIMEZONES = [
  "Asia/Jakarta",
  "Asia/Makassar",
  "Asia/Jayapura",
  "UTC",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
] as const;

const THEME_OPTIONS: Array<{
  value: Theme;
  label: string;
  description: string;
}> = [
  {
    value: "dark-fantasy",
    label: "Dark Fantasy",
    description: "Obsidian ledger with warm guild gold accents.",
  },
  {
    value: "light-fantasy",
    label: "Light Fantasy",
    description: "Aged parchment chronicle for bright reading.",
  },
  {
    value: "system",
    label: "System Preference",
    description: "Follow your operating system appearance.",
  },
];

function ThemeIcon({ theme }: { theme: Theme }) {
  if (theme === "dark-fantasy") return <MoonIcon className="h-4 w-4" />;
  if (theme === "light-fantasy") return <SunIcon className="h-4 w-4" />;
  return <SparkIcon className="h-4 w-4" />;
}

export function SettingsPage() {
  const { user, updateUser, logout } = useAuth();
  const { theme: activeTheme, setTheme } = useTheme();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["users", "me"],
    queryFn: () => api.getMe(),
    enabled: Boolean(user),
  });

  const profile = profileQuery.data ?? user;

  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [dailyStreakTarget, setDailyStreakTarget] = useState(
    String(profile?.dailyStreakTarget ?? 3),
  );
  const [timezone, setTimezone] = useState(profile?.timezone ?? "UTC");
  const [selectedTheme, setSelectedTheme] = useState<Theme>(
    profile?.theme ?? activeTheme,
  );
  const [initialized, setInitialized] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (profileQuery.data && !initialized) {
      setDisplayName(profileQuery.data.displayName);
      setDailyStreakTarget(String(profileQuery.data.dailyStreakTarget));
      setTimezone(profileQuery.data.timezone);
      setSelectedTheme(profileQuery.data.theme);
      setInitialized(true);
    }
  }, [profileQuery.data, initialized]);

  const updateMutation = useMutation({
    mutationFn: (input: UpdateProfileInput) => api.updateMe(input),
    onMutate: () => {
      setSaveSuccess(null);
      setSaveError(null);
    },
    onSuccess: async (updated) => {
      updateUser(updated);
      setDisplayName(updated.displayName);
      setDailyStreakTarget(String(updated.dailyStreakTarget));
      setTimezone(updated.timezone);
      setSelectedTheme(updated.theme);
      setSaveSuccess("Settings saved to your Guild Profile.");

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["users", "me"] }),
        queryClient.invalidateQueries({ queryKey: ["streaks"] }),
        queryClient.invalidateQueries({ queryKey: ["statistics"] }),
        queryClient.invalidateQueries({ queryKey: ["quests"] }),
      ]);
    },
    onError: (err) => {
      setSaveError(
        err instanceof Error ? err.message : "Could not save settings.",
      );
    },
  });

  if (!user) return null;

  const handleThemeSelect = (next: Theme) => {
    setSelectedTheme(next);
    setTheme(next);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (updateMutation.isPending) return;

    const trimmedName = displayName.trim();
    const parsedTarget = Number(dailyStreakTarget);
    const trimmedTz = timezone.trim();
    const errors: Record<string, string> = {};

    if (trimmedName.length < 2 || trimmedName.length > 40) {
      errors.displayName = "Display name must be between 2 and 40 characters.";
    }

    if (
      !Number.isInteger(parsedTarget) ||
      parsedTarget < 1 ||
      parsedTarget > DAILY_STREAK_TARGET_MAX
    ) {
      errors.dailyStreakTarget = `Daily quest target must be an integer between 1 and ${DAILY_STREAK_TARGET_MAX}.`;
    }

    if (!trimmedTz || !isValidTimeZone(trimmedTz)) {
      errors.timezone = "Enter a valid IANA timezone (e.g. Asia/Jakarta or UTC).";
    }

    if (!(THEMES as readonly string[]).includes(selectedTheme)) {
      errors.theme = "Invalid theme selection.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const candidate: UpdateProfileInput = {
      displayName: trimmedName,
      dailyStreakTarget: parsedTarget,
      timezone: trimmedTz,
      theme: selectedTheme,
    };
    const parsed = updateProfileSchema.safeParse(candidate);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    updateMutation.mutate(parsed.data);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border-ornate)] bg-[var(--bg-elevated)] p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
          Guild Preferences
        </p>
        <h1 className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
          Adventurer Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Configure your profile identity, daily streak target, local timezone, and journal theme.
        </p>
      </section>

      {profileQuery.isLoading && !profileQuery.data ? (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-sm text-[var(--text-muted)]">
          Loading guild settings…
        </div>
      ) : profileQuery.isError ? (
        <div className="space-y-3 rounded-lg border border-[var(--accent-crimson)]/40 bg-[var(--bg-elevated)] p-6 text-sm">
          <p className="text-[var(--accent-crimson)]">
            Could not load your profile settings.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void profileQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          {saveSuccess && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-md border border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] px-4 py-3 text-sm text-[var(--accent-emerald)]"
            >
              <span className="flex items-center gap-2">
                <SparkIcon className="h-4 w-4 shrink-0" />
                <span>{saveSuccess}</span>
              </span>
              <button
                type="button"
                onClick={() => setSaveSuccess(null)}
                className="cursor-pointer text-xs underline-offset-2 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {saveError && (
            <div
              role="alert"
              className="rounded-md border border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson-soft)] px-4 py-3 text-sm text-[var(--accent-crimson)]"
            >
              {saveError}
            </div>
          )}

          {/* A. Profile & Identity */}
          <Panel
            eyebrow="Guild Record"
            title="Profile & Identity"
            headerRight={
              <Link
                to="/character"
                className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline"
              >
                Edit Character in Folio
              </Link>
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Display Name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                hint="2–40 characters shown across your Guild Hall."
                error={fieldErrors.displayName}
                required
              />
              <Input
                label="Account Email"
                value={profile?.email ?? ""}
                readOnly
                disabled
                hint="Primary account identifier (read-only)."
              />
            </div>
          </Panel>

          {/* B. Adventure Preferences */}
          <Panel eyebrow="Discipline & Time" title="Adventure Preferences">
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Input
                  label={`Daily Quest Target (1–${DAILY_STREAK_TARGET_MAX})`}
                  type="number"
                  min={1}
                  max={DAILY_STREAK_TARGET_MAX}
                  value={dailyStreakTarget}
                  onChange={(e) => setDailyStreakTarget(e.target.value)}
                  error={fieldErrors.dailyStreakTarget}
                  required
                />
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  Determines how many Daily Quests are required each day to qualify for your
                  daily streak. Changes only apply to future days and do not alter recorded
                  streak history.
                </p>
              </div>

              <div className="space-y-2">
                <Input
                  label="IANA Timezone"
                  list="iana-timezones"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="e.g. Asia/Jakarta"
                  error={fieldErrors.timezone}
                  required
                />
                <datalist id="iana-timezones">
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz} />
                  ))}
                </datalist>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {COMMON_TIMEZONES.slice(0, 4).map((tz) => (
                    <button
                      key={tz}
                      type="button"
                      onClick={() => setTimezone(tz)}
                      className={`cursor-pointer rounded border px-2 py-0.5 text-[11px] transition-colors ${
                        timezone === tz
                          ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {tz}
                    </button>
                  ))}
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  Used for your local day boundaries on Dashboard, Streak, and Activity Calendar.
                </p>
              </div>
            </div>
          </Panel>

          {/* C. Appearance & Theme */}
          <Panel eyebrow="Journal Aesthetics" title="Appearance & Theme">
            <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Theme selection">
              {THEME_OPTIONS.map((opt) => {
                const active = selectedTheme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleThemeSelect(opt.value)}
                    className={`flex cursor-pointer flex-col items-start gap-2 rounded-lg border p-4 text-left transition-colors ${
                      active
                        ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-inset)] hover:border-[var(--border-ornate)]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-display text-sm font-semibold text-[var(--text-primary)]">
                        <ThemeIcon theme={opt.value} />
                        {opt.label}
                      </span>
                      {active && <Badge tone="gold">Active</Badge>}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </Panel>

          <div className="flex justify-end">
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "Saving Settings…" : "Save Settings"}
            </Button>
          </div>
        </form>
      )}

      {/* D. Account & Security */}
      <Panel eyebrow="Session" title="Account & Security">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 text-xs text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-[var(--text-primary)]">{profile?.email}</span>
              <Badge tone={profile?.emailVerifiedAt ? "emerald" : "neutral"}>
                {profile?.emailVerifiedAt ? "Email Verified" : "Email Unverified"}
              </Badge>
            </div>
            <p className="text-[var(--text-muted)]">
              Session is secured via HTTP-only refresh cookie and in-memory access token.
            </p>
          </div>

          {!confirmLogout ? (
            <Button variant="danger" size="sm" onClick={() => setConfirmLogout(true)}>
              Sign Out
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfirmLogout(false)}>
                Cancel
              </Button>
              <Button variant="danger" size="sm" onClick={() => void logout()}>
                Confirm Sign Out
              </Button>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}

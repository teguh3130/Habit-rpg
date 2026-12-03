import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { isValidTimeZone, registerSchema } from "@habit-rpg/shared";
import { useAuth } from "../auth/AuthContext";
import { ApiClientError } from "../lib/api";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { OrnateDivider, ScrollIcon } from "../components/ui/Icons";
import { Input } from "../components/ui/Input";
import { Panel } from "../components/ui/Panel";

interface FieldErrors {
  displayName?: string;
  characterName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

function detectTimezone(): string | undefined {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidTimeZone(tz) ? tz : undefined;
  } catch {
    return undefined;
  }
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState("");
  const [characterName, setCharacterName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);

    const timezone = detectTimezone();
    const parsed = registerSchema.safeParse({
      displayName,
      characterName,
      email,
      password,
      ...(timezone ? { timezone } : {}),
    });

    const nextErrors: FieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match";
    }

    if (!parsed.success || Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await register(parsed.data);
      navigate("/app", { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "EMAIL_UNAVAILABLE") {
          setFormError("This email cannot be used for registration.");
        } else if (err.status === 429) {
          setFormError("Too many registration attempts. Please try again later.");
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError("Unable to reach the Guild Hall right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-4 sm:py-8">
      <Panel
        eyebrow="Guild Charter"
        title="Forge Your Adventurer"
        headerRight={<Badge tone="emerald"><ScrollIcon className="h-3.5 w-3.5" />Register</Badge>}
      >
        <p className="mb-5 text-sm text-[var(--text-secondary)]">
          Create your account and character to start tracking quests, XP, and streaks.
        </p>

        {formError && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-[var(--accent-crimson)]/50 bg-[var(--accent-crimson-soft)] px-3.5 py-2.5 text-sm text-[var(--accent-crimson)]"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <Input
            label="Display Name"
            type="text"
            autoComplete="name"
            placeholder="Aria"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            error={fieldErrors.displayName}
            disabled={submitting}
            required
          />

          <Input
            label="Character Name"
            type="text"
            placeholder="Aria the Pathfinder"
            value={characterName}
            onChange={(e) => setCharacterName(e.target.value)}
            error={fieldErrors.characterName}
            hint="Your adventurer's name in the Guild Hall (2–40 characters)."
            disabled={submitting}
            required
          />

          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="aria@guild.example"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            disabled={submitting}
            required
          />

          <Input
            label="Password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 10 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            hint="10–128 characters, including at least one letter and one digit."
            disabled={submitting}
            required
          />

          <Input
            label="Confirm Password"
            type="password"
            autoComplete="new-password"
            placeholder="Repeat your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={fieldErrors.confirmPassword}
            disabled={submitting}
            required
          />

          <Button type="submit" size="lg" disabled={submitting} className="mt-1 w-full">
            {submitting ? "Signing the Charter…" : "Join the Guild"}
          </Button>
        </form>

        <OrnateDivider className="my-5" />

        <p className="text-center text-sm text-[var(--text-secondary)]">
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </Panel>
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { loginSchema } from "@habit-rpg/shared";
import { useAuth } from "../auth/AuthContext";
import { ApiClientError } from "../lib/api";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { CrestIcon, OrnateDivider } from "../components/ui/Icons";
import { Input } from "../components/ui/Input";
import { Panel } from "../components/ui/Panel";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const next: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "email" && !next.email) next.email = issue.message;
        if (key === "password" && !next.password) next.password = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data);
      navigate(from && from !== "/login" && from !== "/register" ? from : "/app", { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "INVALID_CREDENTIALS") {
          setFormError("Invalid email or password.");
        } else if (err.status === 429) {
          setFormError("Too many sign-in attempts. Please wait a moment and try again.");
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
        eyebrow="Guild Entrance"
        title="Return to the Guild Hall"
        headerRight={<Badge tone="gold"><CrestIcon className="h-3.5 w-3.5" />Sign In</Badge>}
      >
        <p className="mb-5 text-sm text-[var(--text-secondary)]">
          Enter your credentials to unseal your adventurer&apos;s journal.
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
            autoComplete="current-password"
            placeholder="Your secret passphrase"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            disabled={submitting}
            required
          />

          <Button type="submit" size="lg" disabled={submitting} className="mt-1 w-full">
            {submitting ? "Entering Guild Hall…" : "Enter Guild Hall"}
          </Button>
        </form>

        <OrnateDivider className="my-5" />

        <p className="text-center text-sm text-[var(--text-secondary)]">
          New to Habit RPG?{" "}
          <Link
            to="/register"
            className="font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline"
          >
            Begin your adventure
          </Link>
        </p>
      </Panel>
    </div>
  );
}

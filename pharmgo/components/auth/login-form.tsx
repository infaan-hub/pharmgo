"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import {
  adminLoginRequest,
  ApiError,
  errorMessage,
  loginRequest,
} from "@/lib/api";
import {
  consumeSessionEndedMessage,
  detectSessionClientKind,
  getOrCreateDeviceId,
} from "@/lib/auth/client";
import { defaultHomeForRole } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export function LoginForm({
  pharmacyId,
  adminOnly = false,
  pharmacyName,
}: {
  pharmacyId?: string;
  adminOnly?: boolean;
  pharmacyName?: string;
}) {
  const router = useRouter();
  const { setSession } = useAuth();
  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sessionEnded, setSessionEnded] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    setSessionEnded(consumeSessionEndedMessage());
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const deviceId = getOrCreateDeviceId();
      const clientKind = detectSessionClientKind();
      const result = adminOnly
        ? await adminLoginRequest({ identifier: identifier.trim(), password, deviceId, clientKind })
        : await loginRequest({
            identifier: identifier.trim(),
            password,
            pharmacyId,
            deviceId,
            clientKind,
          });
      setSession(result.access, result.user);
      router.replace(defaultHomeForRole(result.user.role));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : errorMessage(err) || "Sign-in failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {sessionEnded ? (
        <div className="rounded-[10px] border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
          {sessionEnded}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-[10px] border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </div>
      ) : null}

      <Field label="Username">
        <Input
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="Username"
          required
        />
      </Field>
      <Field label="Password">
        <Input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          required
        />
      </Field>

      <Button type="submit" size="lg" className="w-full" loading={submitting}>
        {adminOnly
          ? "Sign in as administrator"
          : pharmacyName
            ? `Sign in to ${pharmacyName}`
            : "Sign in"}
      </Button>

    </form>
  );
}

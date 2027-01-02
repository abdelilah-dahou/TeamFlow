"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ApiError, isTooMany, register, waitingTime } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { SignUp } from "@/lib/registration";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

function problemText(err: unknown): string {
  if (isTooMany(err)) return `Too many sign-in attempts. Try again ${waitingTime(err.retryAfter)}.`;
  if (!(err instanceof ApiError)) return "TeamFlow did not answer. Check your connection and try again.";
  const data = err.data as Record<string, unknown> | null;
  const detail = data && (data.detail || Object.values(data).flat().join(" "));
  return String(detail || "The email or the password is not right. Try again.");
}

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  onText: (text: string) => void;
}

function TextField({ label, onText, ...input }: FieldProps) {
  return (
    <Field label={label}>
      <Input required onChange={(e) => onText(e.target.value)} {...input} />
    </Field>
  );
}

/** Signs in, or first makes an account: with a workspace of its own, or in the one that invited. */
export function AccountForm({ mode, signUp }: { mode: "login" | "register"; signUp: SignUp }) {
  const { login } = useAuth();
  const router = useRouter();
  const [typedEmail, setEmail] = useState("");
  const [name, setName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const invited = mode === "register" && signUp.state === "invited" ? signUp : null;
  const email = invited?.invitation.email ?? typedEmail;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === "register") {
        const place = invited ? { invitation: invited.code } : { organization_name: organizationName || undefined };
        await register({ email, name, password, ...place });
        toast.success("Account created");
      }
      await login(email, password);
      toast.success(`Welcome back, ${email}!`);
      router.replace("/dashboard");
    } catch (err) {
      toast.error(problemText(err));
    } finally {
      setSubmitting(false);
    }
  }

  const action = mode === "login" ? "Sign in to workspace" : "Create account";
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {mode === "register" && (
        <TextField label="Full name" type="text" autoComplete="name" value={name} onText={setName} placeholder="Alex Morgan" />
      )}
      {mode === "register" && !invited && (
        <TextField
          label="Company / organization"
          type="text"
          autoComplete="organization"
          value={organizationName}
          onText={setOrganizationName}
          placeholder="Acme Corp"
        />
      )}
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onText={setEmail}
        placeholder="name@company.example"
        readOnly={Boolean(invited)}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete={mode === "login" ? "current-password" : "new-password"}
        value={password}
        onText={setPassword}
      />
      <Button type="submit" isLoading={submitting} className="w-full">
        {submitting ? "One moment…" : action}
      </Button>
    </form>
  );
}

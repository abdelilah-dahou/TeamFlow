"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ApiError, isTooMany, register, waitingTime } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { SignUp } from "@/lib/registration";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";

function problemText(err: unknown): string {
  if (isTooMany(err)) return `Too many sign-in attempts. Try again ${waitingTime(err.retryAfter)}.`;
  if (!(err instanceof ApiError)) return "Network error — please verify server status.";
  const data = err.data as Record<string, unknown> | null;
  const detail = data && (data.detail || Object.values(data).flat().join(" "));
  return String(detail || "Invalid credentials. Please try again.");
}

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  onText: (text: string) => void;
}

function Field({ label, onText, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-ink">
        {label}
      </label>
      <input id={id} required onChange={(e) => onText(e.target.value)} className={fieldClasses} {...input} />
    </div>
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
    <form onSubmit={onSubmit} className="space-y-3.5">
      {mode === "register" && (
        <Field label="Full name" type="text" value={name} onText={setName} placeholder="Alex Morgan" />
      )}
      {mode === "register" && !invited && (
        <Field
          label="Company / organization"
          type="text"
          value={organizationName}
          onText={setOrganizationName}
          placeholder="Acme Corp"
        />
      )}
      <Field
        label="Email"
        type="email"
        value={email}
        onText={setEmail}
        placeholder="name@company.example"
        readOnly={Boolean(invited)}
      />
      <Field label="Password" type="password" value={password} onText={setPassword} placeholder="••••••••" />
      <button type="submit" disabled={submitting} className={buttonVariants({ className: "w-full" })}>
        {submitting ? "Processing..." : action}
      </button>
    </form>
  );
}

"use client";

import { useState } from "react";
import { toast } from "sonner";
import { NoWayIn } from "@/components/auth/ClerkEntry";
import { ClerkSecurity } from "@/components/auth/ClerkSecurity";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { apiErrorDetail, apiFetch, isTooMany, setTokens } from "@/lib/api";
import { usePasswordSignIn } from "@/lib/registration";

const CLERK_CONFIGURED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export function SecurityTab() {
  const passwords = usePasswordSignIn();
  if (passwords) return <PasswordForm />;
  return CLERK_CONFIGURED ? <ClerkSecurity /> : <NoWayIn />;
}

function PasswordForm() {
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const result = await apiFetch<{ access?: string; refresh?: string }>("/auth/change-password/", {
        method: "POST",
        body: { old_password: oldPassword, new_password: newPassword },
      });
      // Other sessions were signed out; keep this browser signed in with its new session.
      if (result?.access) setTokens(result.access, result.refresh);
      toast.success("Password changed. You are signed out everywhere else.");
      setOldPassword("");
      setNewPassword("");
    } catch (err) {
      toast.error(
        isTooMany(err)
          ? apiErrorDetail(err, "")
          : "The password was not changed. Check your current password."
      );
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <Panel title="Change password" description="You stay signed in here. Everywhere else you are signed out.">
      <form onSubmit={handleChangePassword} className="max-w-md space-y-4">
        <Field label="Current password" required>
          <Input type="password" required autoComplete="current-password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
        </Field>
        <Field label="New password" required>
          <Input type="password" required autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </Field>
        <Button type="submit" isLoading={savingPassword}>
          Update password
        </Button>
      </form>
    </Panel>
  );
}

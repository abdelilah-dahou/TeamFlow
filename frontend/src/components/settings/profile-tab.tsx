"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { Field, Input, textareaClasses } from "@/components/ui/input";
import { apiErrorDetail, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";
import { roleLabel } from "@/lib/ui";

function Who({ user }: { user: User }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar name={user.name} email={user.email} size={48} />
      <div className="min-w-0">
        <p className="break-words text-sm font-semibold text-ink">{user.name || user.email}</p>
        <p className="text-xs text-ink-muted">{roleLabel(user.role)}</p>
      </div>
    </div>
  );
}

export function ProfileTab() {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [savingProfile, setSavingProfile] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch("/auth/me/", {
        method: "PATCH",
        body: { name, avatar_url: avatarUrl, bio },
      });
      await refreshUser();
      toast.success("Profile saved");
    } catch (err) {
      toast.error(apiErrorDetail(err, "Your profile could not be saved."));
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <>
      <Panel title="Your profile" description="How the others in your workspace see you.">
        <form onSubmit={handleSaveProfile} className="max-w-md space-y-4">
          {user && <Who user={user} />}
          <Field label="Full name">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Email address" hint="You sign in with this address. It cannot be changed here.">
            <Input disabled value={user?.email || ""} />
          </Field>
          <Field label="Picture" hint="The web address of a picture of you.">
            <Input value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://example.com/photo.jpg" />
          </Field>
          <Field label="What you do here">
            <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className={textareaClasses} />
          </Field>
          <Button type="submit" isLoading={savingProfile}>
            Save profile
          </Button>
        </form>
      </Panel>
      <Panel title="Light or dark" description="Only for this browser. “As device” follows your computer or phone.">
        <ThemeToggle variant="segmented" className="max-sm:flex" />
      </Panel>
    </>
  );
}

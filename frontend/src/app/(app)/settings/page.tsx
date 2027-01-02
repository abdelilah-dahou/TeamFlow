"use client";

import { useState } from "react";
import { Building2, Download, KeyRound, Plug, User } from "lucide-react";
import { ExportTab } from "@/components/settings/export-tab";
import { GitHubPanel } from "@/components/settings/github-panel";
import { ProfileTab } from "@/components/settings/profile-tab";
import { SecurityTab } from "@/components/settings/security-tab";
import { SlackPanel } from "@/components/settings/slack-panel";
import { WorkspaceTab } from "@/components/settings/workspace-tab";
import { PageHeader } from "@/components/ui/page-header";
import { TabBar } from "@/components/ui/tab-bar";
import { useQueryParam } from "@/lib/hooks";

const TABS = [
  { value: "profile", label: "Profile", icon: User },
  { value: "security", label: "Security", icon: KeyRound },
  { value: "workspace", label: "Workspace", icon: Building2 },
  { value: "integrations", label: "GitHub & Slack", icon: Plug },
  { value: "export", label: "Export", icon: Download },
] as const;
type SettingsTab = (typeof TABS)[number]["value"];

const CONTENT: Record<SettingsTab, React.ReactNode> = {
  profile: <ProfileTab />,
  security: <SecurityTab />,
  workspace: <WorkspaceTab />,
  integrations: (
    <>
      <GitHubPanel />
      <SlackPanel />
    </>
  ),
  export: <ExportTab />,
};

export default function SettingsPage() {
  const [chosenTab, setActiveTab] = useState<SettingsTab | null>(null);
  // Other pages link to one tab with ?tab=.
  const linkedTab = useQueryParam("tab");
  const activeTab = chosenTab ?? TABS.find((tab) => tab.value === linkedTab)?.value ?? "profile";

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="Your own profile, and the workspace you are in." />
      <TabBar label="Settings" items={TABS} value={activeTab} onChange={setActiveTab} className="mb-6" />
      {TABS.map(({ value }) => (
        // A tab that is not shown stays, so that half-filled fields are still there when you come back.
        <div key={value} hidden={value !== activeTab} className="space-y-4">
          {CONTENT[value]}
        </div>
      ))}
    </div>
  );
}

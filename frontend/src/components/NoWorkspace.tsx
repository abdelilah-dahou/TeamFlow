import { Building2 } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

/** Somebody who left their last workspace and may not make a new one. Invitations show above it. */
export function NoWorkspace() {
  return (
    <EmptyState
      icon={Building2}
      title="You are not in a workspace"
      text="Ask the owner or an admin of a workspace to invite you. The invitation then shows on this page."
    />
  );
}

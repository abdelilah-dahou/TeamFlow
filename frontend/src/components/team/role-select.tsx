import { Select } from "@/components/ui/select";
import type { HumanRole } from "@/lib/types";
import { HUMAN_ROLE_OPTIONS } from "@/lib/ui";

/** The roles a person can have. Only an owner gives the two that manage others. */
export function RoleSelect({ value, onChange, isOwner }: { value: HumanRole; onChange: (role: HumanRole) => void; isOwner: boolean }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as HumanRole)}>
      {HUMAN_ROLE_OPTIONS.map((option) => (
        <option key={option.value} value={option.value} disabled={option.value !== "member" && !isOwner}>
          {option.label}: {option.description.toLowerCase()}
        </option>
      ))}
    </Select>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, apiErrorDetail, apiFetch } from "./api";
import { queryKeys } from "./queries";
import type { User } from "./types";

/** An AI agent the workspace defined itself, as its owner and admins see it. */
export interface CustomAgent {
  id: number;
  user: number;
  name: string;
  title: string;
  instructions: string;
  can_write_code: boolean;
  is_active: boolean;
}

export type CustomAgentInput = Omit<CustomAgent, "id" | "user">;

const CUSTOM_AGENTS_KEY = ["custom-agents"] as const;

export function isCustomAgent(user: Pick<User, "agent_key">): boolean {
  return Boolean(user.agent_key?.startsWith("custom-"));
}

/** The custom agent a ticket is assigned to, or null for people, built-in agents and nobody. */
export function assignedCustomAgent(members: User[], assignee: number | null | undefined): User | null {
  return members.find((member) => member.id === assignee && isCustomAgent(member)) ?? null;
}

/** Agents that are turned off stay listed on tickets they hold but can't take new ones, and neither can people who have not joined yet. */
export function canBeAssigned(user: User): boolean {
  if (user.membership_status === "invited") return false;
  return !isCustomAgent(user) || user.is_active;
}

function saveError(err: unknown): string {
  if (err instanceof ApiError && err.data && typeof err.data === "object") {
    const name = (err.data as { name?: unknown }).name;
    if (Array.isArray(name) && typeof name[0] === "string") return name[0];
  }
  return apiErrorDetail(err, "The agent could not be saved.");
}

export function useCustomAgents() {
  return useQuery({
    queryKey: CUSTOM_AGENTS_KEY,
    queryFn: () => apiFetch<CustomAgent[]>("/agents/custom/"),
  });
}

/** Creates an agent, or changes the one with the given id. */
export function useSaveCustomAgent(agentId?: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ is_active, ...input }: CustomAgentInput) =>
      agentId === undefined
        ? apiFetch<CustomAgent>("/agents/custom/", { method: "POST", body: input })
        : apiFetch<CustomAgent>(`/agents/custom/${agentId}/`, { method: "PATCH", body: { ...input, is_active } }),
    onSuccess: (agent) => {
      toast.success(agentId === undefined ? `${agent.name} can now be assigned tickets` : `${agent.name} is updated`);
      queryClient.invalidateQueries({ queryKey: CUSTOM_AGENTS_KEY });
      queryClient.invalidateQueries({ queryKey: queryKeys.team });
    },
    onError: (err) => {
      toast.error(saveError(err));
    },
  });
}

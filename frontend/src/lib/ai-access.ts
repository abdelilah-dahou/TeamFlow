import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorDetail, apiFetch } from "./api";

export interface PlatformWorkspace {
  id: number;
  name: string;
  founder: string | null;
  members: number;
  created_at: string;
  ai_allowed: boolean;
}

export interface PlatformWorkspaces {
  /** "all": every workspace may use the AI keys, whatever is set here. */
  ai_access: "approved" | "all";
  total: number;
  workspaces: PlatformWorkspace[];
}

const KEY = ["platform-workspaces"] as const;

export function usePlatformWorkspaces(search: string) {
  return useQuery({
    queryKey: [...KEY, search],
    queryFn: () => apiFetch<PlatformWorkspaces>(`/platform/workspaces/?search=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useAiAccessMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ai_allowed }: Pick<PlatformWorkspace, "id" | "ai_allowed">) =>
      apiFetch<PlatformWorkspace>(`/platform/workspaces/${id}/`, { method: "PATCH", body: { ai_allowed } }),
    onSuccess: (row) => {
      toast.success(row.ai_allowed ? `${row.name} may use AI agents` : `AI agents are stopped for ${row.name}`);
      return queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) => {
      toast.error(apiErrorDetail(err, "The change was not saved"));
    },
  });
}

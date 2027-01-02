"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import type { Notification, User } from "@/lib/types";

export function useNotifications(user: User | null) {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  useEffect(() => {
    if (!user) return;
    apiFetch<Notification[]>("/notifications/")
      .then((data) => {
        if (Array.isArray(data)) setNotifications(data);
        else if (data && typeof data === "object" && "results" in data) {
          setNotifications((data as { results: Notification[] }).results || []);
        }
      })
      .catch(() => {});
  }, [user]);

  const markAllRead = async () => {
    try {
      await apiFetch("/notifications/read_all/", { method: "POST" });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      toast.success("All notifications marked as read");
    } catch {
      toast.error("The notifications could not be marked as read. Try again.");
    }
  };

  const markSingleRead = async (id: number) => {
    try {
      await apiFetch(`/notifications/${id}/read/`, { method: "POST" });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch {}
  };

  return { notifications, markAllRead, markSingleRead };
}

export type Notifications = ReturnType<typeof useNotifications>;

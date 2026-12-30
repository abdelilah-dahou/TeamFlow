"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useMounted } from "@/lib/hooks";
import { Toaster as SonnerToaster } from "sonner";

export function AppToaster() {
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();

  const activeTheme = (mounted ? resolvedTheme : "dark") as "light" | "dark";

  return (
    <SonnerToaster
      position="top-right"
      theme={activeTheme}
      closeButton
      toastOptions={{
        className: "font-sans",
        classNames: {
          success: "[&_[data-icon]]:text-success-text",
          warning: "[&_[data-icon]]:text-warning-text",
          info: "[&_[data-icon]]:text-info-text",
          error: "[&_[data-icon]]:text-danger-text",
        },
        style: {
          background: "var(--cm-surface-overlay)",
          border: "1px solid var(--cm-line)",
          borderRadius: "var(--radius-card)",
          boxShadow: "var(--cm-shadow-md)",
          color: "var(--cm-ink)",
        },
      }}
    />
  );
}

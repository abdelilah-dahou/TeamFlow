"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useMounted } from "@/lib/hooks";
import { Sun, Moon, Laptop } from "lucide-react";
import { toast } from "sonner";

interface ThemeToggleProps {
  showLabel?: boolean;
  className?: string;
  variant?: "icon" | "segmented";
}

export function ThemeToggle({ showLabel = false, className = "", variant = "icon" }: ThemeToggleProps) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const mounted = useMounted();

  if (!mounted) {
    return (
      <div
        className={`h-9 w-9 rounded-control border border-line bg-surface-raised animate-pulse ${className}`}
        aria-hidden="true"
      />
    );
  }

  const isDark = resolvedTheme === "dark";

  const handleToggle = () => {
    const nextTheme = isDark ? "light" : "dark";
    setTheme(nextTheme);
    toast.success(nextTheme === "light" ? "Mode clair activé" : "Mode sombre activé", {
      description: nextTheme === "light" ? "Palette claire Carmin" : "Palette sombre Carmin",
      duration: 2000,
    });
  };

  if (variant === "segmented") {
    return (
      <div
        role="radiogroup"
        aria-label="Sélection du thème d'affichage"
        className={`inline-flex items-center gap-1 p-1 rounded-control border border-line bg-surface-sunken ${className}`}
      >
        <button
          type="button"
          role="radio"
          aria-checked={theme === "light"}
          onClick={() => {
            setTheme("light");
            toast.success("Mode clair activé");
          }}
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-control text-xs font-bold transition-all cursor-pointer ${
            theme === "light"
              ? "bg-surface-overlay text-ink border border-line-strong"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Sun className="h-3.5 w-3.5" />
          <span>Clair</span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={theme === "dark"}
          onClick={() => {
            setTheme("dark");
            toast.success("Mode sombre activé");
          }}
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-control text-xs font-bold transition-all cursor-pointer ${
            theme === "dark"
              ? "bg-surface-overlay text-ink border border-line-strong"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Moon className="h-3.5 w-3.5" />
          <span>Sombre</span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={theme === "system"}
          onClick={() => {
            setTheme("system");
            toast.success("Thème système synchronisé");
          }}
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-control text-xs font-bold transition-all cursor-pointer ${
            theme === "system"
              ? "bg-surface-overlay text-ink border border-line-strong"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Laptop className="h-3.5 w-3.5" />
          <span>Système</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
      title={isDark ? "Mode clair" : "Mode sombre"}
      className={`relative inline-flex items-center justify-center h-9 w-9 rounded-control border border-line bg-surface text-ink hover:text-ink hover:border-line-strong hover:bg-surface transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 transition-transform duration-200 hover:rotate-45" />
      ) : (
        <Moon className="h-4 w-4 transition-transform duration-200 hover:-rotate-12" />
      )}
      {showLabel && (
        <span className="ml-2 text-xs font-bold">
          {isDark ? "Mode clair" : "Mode sombre"}
        </span>
      )}
    </button>
  );
}

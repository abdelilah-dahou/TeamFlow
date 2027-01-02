"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useMounted } from "@/lib/hooks";
import { Laptop, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";

interface ThemeToggleProps {
  className?: string;
  variant?: "icon" | "segmented";
}

const THEMES = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "As device", icon: Laptop },
] as const;

/** Changes between light and dark. The whole screen changes at once, so no message has to say it. */
export function ThemeToggle({ className, variant = "icon" }: ThemeToggleProps) {
  const { theme = "system", setTheme, resolvedTheme } = useTheme();
  const mounted = useMounted();

  if (variant === "segmented") {
    return (
      <Segmented
        label="Theme"
        options={THEMES}
        value={(mounted ? theme : "system") as (typeof THEMES)[number]["value"]}
        onChange={setTheme}
        className={className}
      />
    );
  }

  const isDark = !mounted || resolvedTheme === "dark";
  const Icon = isDark ? Sun : Moon;
  const text = isDark ? "Use the light theme" : "Use the dark theme";
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={text}
      title={text}
      className={buttonVariants({ variant: "ghost", size: "icon", className: cn("text-ink-muted hover:text-ink", className) })}
    >
      {mounted && <Icon className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}

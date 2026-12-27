import { describe, it, expect } from "vitest";
import { ThemeToggle } from "./ThemeToggle";
import { ThemeProvider } from "@/lib/providers/theme-provider";
import { AppToaster } from "./AppToaster";
import {
  ROLE_COLORS,
  USER_STATUS_STYLES,
  TASK_TYPE_STYLES,
  PRIORITY_STYLES,
} from "@/lib/ui";
import { buttonVariants } from "./ui/button";
import { selectVariants } from "./ui/select";
import { tabsTriggerVariants } from "./ui/tabs";

describe("Theme System & Light Mode (Mode Clair) Tokens", () => {
  describe("Component Exports", () => {
    it("exports ThemeToggle and ThemeProvider as valid React components", () => {
      expect(ThemeToggle).toBeDefined();
      expect(typeof ThemeToggle).toBe("function");
      expect(ThemeProvider).toBeDefined();
      expect(typeof ThemeProvider).toBe("function");
      expect(AppToaster).toBeDefined();
      expect(typeof AppToaster).toBe("function");
    });
  });

  describe("Dual Mode Design Tokens", () => {
    it("styles the primitives with chart tokens, which carry both themes", () => {
      const classes = [
        ...(["default", "secondary", "outline", "ghost", "inverse", "danger"] as const).map((variant) =>
          buttonVariants({ variant })
        ),
        selectVariants(),
        tabsTriggerVariants({ active: true }),
        tabsTriggerVariants({ active: false }),
      ];
      classes.forEach((value) => {
        expect(value).toMatch(/\btext-(ink|on-red|red-text|on-inverse)/);
        expect(value).not.toContain("dark:");
        expect(value).not.toMatch(/-(slate|indigo|rose)-\d/);
      });
    });

    it("keeps every role badge neutral, since a role is not a status", () => {
      Object.values(ROLE_COLORS).forEach((classes) => {
        expect(classes).toContain("bg-surface-raised");
        expect(classes).toContain("border-");
        expect(classes).toContain("text-");
      });
    });

    it("colours statuses and task types with chart tokens", () => {
      expect(USER_STATUS_STYLES.active.badge).toContain("success-text");
      expect(USER_STATUS_STYLES.offline.badge).toContain("ink-muted");
      // Red is kept for bugs, so a feature is neutral.
      expect(TASK_TYPE_STYLES.feature.style).toContain("bg-surface-raised");
      expect(TASK_TYPE_STYLES.bug.style).toContain("red-text");
      expect(PRIORITY_STYLES.urgent.style).toContain("red-text");
    });
  });
});

import { describe, it, expect } from "vitest";
import {
  initials,
  HUMAN_ROLE_OPTIONS,
  roleLabel,
  ROLE_LABELS,
  ROLE_COLORS,
  TASK_STATUS_LABELS,
  STATUS_DOT,
  PRIORITY_STYLES,
  TASK_TYPE_STYLES,
  TASK_COLUMNS,
  USER_STATUS_STYLES,
} from "./ui";

describe("Frontend UI Primitives & Mappings", () => {
  describe("initials()", () => {
    it("extracts first two initials for two-word names", () => {
      expect(initials("Marcus Aurelius")).toBe("MA");
      expect(initials("Sarah Jenkins")).toBe("SJ");
    });

    it("extracts first two letters for single-word names", () => {
      expect(initials("Antigravity")).toBe("AN");
      expect(initials("Cleopatra")).toBe("CL");
    });

    it("falls back to email prefix when name is empty", () => {
      expect(initials("", "devops@teamflow.dev")).toBe("DT");
      expect(initials("   ", "qa.lead@teamflow.dev")).toBe("QL");
    });

    it("returns '?' when both name and email are empty", () => {
      expect(initials("", "")).toBe("?");
      expect(initials("   ")).toBe("?");
    });
  });

  describe("Role Mappings", () => {
    it("defines distinct labels for all system roles", () => {
      expect(ROLE_LABELS.ceo).toContain("CEO");
      expect(ROLE_LABELS.tech_lead).toContain("Tech lead");
      expect(ROLE_LABELS.backend).toContain("Backend");
      expect(ROLE_LABELS.frontend).toContain("Frontend");
      expect(ROLE_LABELS.qa).toContain("QA");
      expect(ROLE_LABELS.devops).toContain("DevOps");
      expect(ROLE_LABELS.seo).toContain("SEO");
    });

    it("offers people only workspace roles", () => {
      expect(HUMAN_ROLE_OPTIONS.map((option) => option.value)).toEqual(["member", "admin", "ceo"]);
    });

    it("marks only AI agent seats as AI", () => {
      expect(roleLabel("member")).toBe("Member");
      expect(roleLabel("ceo")).toBe("CEO");
      expect(roleLabel("qa", true)).toBe("AI QA engineer");
      expect(roleLabel(undefined)).toBe("Member");
      expect(Object.values(ROLE_LABELS).some((label) => label.startsWith("AI "))).toBe(false);
    });

    it("gives every role the same neutral badge, so the label tells them apart", () => {
      expect(new Set(Object.values(ROLE_COLORS)).size).toBe(1);
      expect(ROLE_COLORS.ceo).toContain("bg-surface-raised");
    });
  });

  describe("Task & Kanban Columns", () => {
    it("defines the 5-stage Kanban flow in correct sequential order", () => {
      expect(TASK_COLUMNS).toEqual([
        "todo",
        "in_progress",
        "in_review",
        "qa",
        "done",
      ]);
    });

    it("maps all statuses to readable human labels", () => {
      expect(TASK_STATUS_LABELS.todo).toBe("To do");
      expect(TASK_STATUS_LABELS.in_progress).toBe("In progress");
      expect(TASK_STATUS_LABELS.in_review).toBe("In review");
      expect(TASK_STATUS_LABELS.qa).toBe("QA / ready for test");
      expect(TASK_STATUS_LABELS.done).toBe("Done");
    });

    it("provides status dot colors for all states with motion-reduce guards", () => {
      expect(STATUS_DOT.todo).toBe("bg-line-strong");
      expect(STATUS_DOT.done).toBe("bg-success-text");
      expect(STATUS_DOT.in_progress).toContain("motion-reduce:animate-none");
      expect(STATUS_DOT.qa).toContain("motion-reduce:animate-none");
    });
  });

  describe("Task Types and Priorities", () => {
    it("defines feature, bug, and task type styles", () => {
      expect(TASK_TYPE_STYLES.feature.label).toBe("Feature");
      expect(TASK_TYPE_STYLES.bug.label).toBe("Bug");
      expect(TASK_TYPE_STYLES.task.label).toBe("Task");
    });

    it("defines priority levels with appropriate styling", () => {
      expect(PRIORITY_STYLES.urgent.style).toContain("red");
      expect(PRIORITY_STYLES.high.style).toContain("warning");
      expect(PRIORITY_STYLES.medium.style).toContain("info");
      expect(PRIORITY_STYLES.low.style).toContain("ink-muted");
    });
  });

  describe("User Status Styles", () => {
    it("provides status styles for active, offline, pending, disabled", () => {
      expect(USER_STATUS_STYLES.active.dot).toContain("success");
      expect(USER_STATUS_STYLES.offline.dot).toContain("line-strong");
      expect(USER_STATUS_STYLES.pending.dot).toContain("warning");
      expect(USER_STATUS_STYLES.disabled.dot).toContain("red");
    });
  });
});

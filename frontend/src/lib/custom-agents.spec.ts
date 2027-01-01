import { describe, expect, it } from "vitest";
import { assignedCustomAgent, canBeAssigned } from "./custom-agents";
import type { User } from "./types";

function seat(id: number, agent_key: string, is_active = true): User {
  return { id, name: `Seat ${id}`, email: `${id}@acme.test`, role: "member", avatar_url: "", agent_key, is_active };
}

const person = seat(1, "");
const athena = seat(2, "pm");
const notes = seat(3, "custom-notes");
const off = seat(4, "custom-off", false);
const members = [person, athena, notes, off];

describe("custom agents", () => {
  it("runs the ticket's own agent only when a custom agent holds it", () => {
    expect(assignedCustomAgent(members, 3)).toBe(notes);
    for (const assignee of [1, 2, 99, null, undefined]) {
      expect(assignedCustomAgent(members, assignee)).toBeNull();
    }
  });

  it("offers everyone but agents that are turned off", () => {
    expect(members.filter(canBeAssigned)).toEqual([person, athena, notes]);
  });

  it("does not offer people who have not accepted their invitation", () => {
    expect(canBeAssigned({ ...person, id: -5, name: "", membership_status: "invited" })).toBe(false);
  });
});

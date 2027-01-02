import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GenerativeMessageRenderer } from "./GenerativeMessageRenderer";
import { readDeployment, readPullRequest, readValidation } from "./card-data";

const block = (kind: string, data: unknown) => "Done.\n```json:teamflow-" + kind + "\n" + JSON.stringify(data) + "\n```";
const pullRequest = { title: "Add totals", status: "merged", pr_url: "https://github.com/acme/shop/pull/1" };
const deployment = { environment: "production", status: "deployed", version: "v9", stages: [{ name: "Tests", status: "success" }] };
const validation = { qa_status: "passed", items: [{ id: "1", label: "Totals add up", passed: true }] };
const shown = (content: string, writtenByAgent: boolean, metadata?: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(GenerativeMessageRenderer, { content, writtenByAgent, metadata }));

describe("cards in comments", () => {
  it.each([
    ["pr", pullRequest, "View on GitHub|Add totals</h4>"],
    ["deployment", deployment, "Deployment to production"],
    ["validation", validation, "Checked by:"],
  ])("show a %s card for an agent, and plain text for a person", (kind, data, mark) => {
    expect(shown(block(kind, data), true)).toMatch(new RegExp(mark));
    const person = shown(block(kind, data), false);
    expect(person).not.toMatch(new RegExp(mark));
    expect(person).toContain("json:teamflow-");
  });

  it("do not appear for fields of the wrong type", () => {
    expect(readPullRequest({ ...pullRequest, status: "approved" })).toBeNull();
    expect(readPullRequest({ ...pullRequest, title: { a: 1 } })).toBeNull();
    expect(readPullRequest({ ...pullRequest, additions: "9", extra: 1 })).toEqual(pullRequest);
    expect(readDeployment({ ...deployment, status: undefined })).toBeNull();
    expect(readDeployment({ ...deployment, stages: [null] })).toBeNull();
    expect(readDeployment({ ...deployment, version: 9 })).toBeNull();
    expect(readValidation({ ...validation, items: "all" })).toBeNull();
    expect(readValidation({ ...validation, items: [{ id: "1", label: ["x"], passed: true }] })).toBeNull();
    expect(readValidation([validation])).toBeNull();
    expect(shown("```json:teamflow-pr\n{broken\n```", true)).not.toContain("<h4");
  });

  it("come from what the server wrote next to an event", () => {
    expect(shown("Released", false, { deployment })).toContain("Deployment to production");
    expect(shown("Released", false, { deployment: "x" })).not.toContain("Deployment to");
  });
});

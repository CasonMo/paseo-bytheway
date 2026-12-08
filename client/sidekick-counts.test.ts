import { describe, expect, it } from "vitest";
import { summarizeTrackedSidekickAgents } from "./sidekick-counts";

describe("summarizeTrackedSidekickAgents", () => {
  it("counts total, running and attention per workspace", () => {
    const summary = summarizeTrackedSidekickAgents([
      { workspaceId: "ws-a", running: true, attention: false },
      { workspaceId: "ws-a", running: false, attention: true },
      { workspaceId: "ws-b", running: false, attention: false },
    ]);
    expect(summary.get("ws-a")).toEqual({ total: 2, running: 1, attention: 1 });
    expect(summary.get("ws-b")).toEqual({ total: 1, running: 0, attention: 0 });
  });
});

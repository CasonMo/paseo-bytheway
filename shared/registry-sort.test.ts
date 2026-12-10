import { describe, expect, it } from "vitest";
import type { ThreadRecord } from "./types";
import { sortThreads } from "../server/registry";

function thread(patch: Partial<ThreadRecord> & Pick<ThreadRecord, "id">): ThreadRecord {
  const { id, ...rest } = patch;
  return {
    id,
    mainAgentId: "main",
    workspaceId: "ws",
    agentId: `agent-${patch.id}`,
    title: patch.id,
    mode: "ask",
    provider: "codex",
    model: "gpt",
    modeId: null,
    thinkingOptionId: null,
    featureValues: {},
    state: "open",
    stateReason: null,
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    syncCursor: null,
    ...rest,
  };
}

describe("sortThreads", () => {
  it("puts pinned threads first, then sorts by updatedAt", () => {
    const sorted = sortThreads([
      thread({ id: "old", updatedAt: 10 }),
      thread({ id: "pinned-old", pinned: true, updatedAt: 5 }),
      thread({ id: "new", updatedAt: 20 }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["pinned-old", "new", "old"]);
  });
});

import { describe, expect, it } from "vitest";
import type { LiveItem, ToolItem } from "../live/types";
import { groupToolCalls, summarizeToolGroup } from "./tool-groups";

function tool(callId: string, detail: Record<string, unknown> = { type: "shell" }, turnId = "t1"): ToolItem {
  return {
    kind: "tool",
    key: `tool:${callId}`,
    callId,
    name: String(detail.type ?? "tool"),
    status: "completed",
    detail,
    error: null,
    turnId,
  };
}

function user(id: string): LiveItem {
  return { kind: "user", key: id, text: id };
}

function reasoning(id: string, turnId = "t1"): LiveItem {
  return { kind: "reasoning", key: id, text: id, phase: "complete", turnId };
}

function assistant(id: string, turnId = "t1"): LiveItem {
  return { kind: "assistant", key: id, text: id, phase: "complete", turnId };
}

describe("groupToolCalls", () => {
  it("leaves full display unchanged", () => {
    const items = [tool("a"), tool("b")];
    expect(groupToolCalls(items, "full")).toEqual(items);
  });

  it("groups consecutive tool calls", () => {
    const items: LiveItem[] = [tool("a"), tool("b"), tool("c")];
    const grouped = groupToolCalls(items, "collapseToolCalls");
    expect(grouped).toHaveLength(1);
    expect(grouped[0]).toMatchObject({
      kind: "toolGroup",
      key: "group:tool:a",
      items: items,
    });
  });

  it("keeps a single tool call as is", () => {
    const item = tool("a");
    expect(groupToolCalls([item], "collapseTurns")).toEqual([item]);
  });

  it("breaks groups at other items and turn boundaries", () => {
    const assistant: LiveItem = {
      kind: "assistant",
      key: "a1",
      text: "done",
      phase: "complete",
      turnId: "t1",
    };
    const items: LiveItem[] = [
      tool("a"),
      tool("b"),
      assistant,
      tool("c", { type: "shell" }, "t2"),
      tool("d", { type: "shell" }, "t2"),
      tool("e", { type: "shell" }, "t3"),
    ];
    const grouped = groupToolCalls(items, "collapseToolCalls");
    expect(grouped.map((item) => item.kind)).toEqual(["toolGroup", "assistant", "toolGroup", "tool"]);
  });

  it("leaves non-groupable tools standalone", () => {
    const items: LiveItem[] = [
      tool("a"),
      tool("b"),
      tool("plan", { type: "plan" }),
      tool("c"),
      tool("d"),
    ];
    const grouped = groupToolCalls(items, "collapseToolCalls");
    expect(grouped.map((item) => item.kind)).toEqual(["toolGroup", "tool", "toolGroup"]);
  });

  it("folds a completed turn into one summary while keeping the final reply", () => {
    const items: LiveItem[] = [
      user("u1"),
      reasoning("think1"),
      tool("a"),
      tool("b"),
      reasoning("think2"),
      assistant("reply"),
    ];
    const grouped = groupToolCalls(items, "collapseTurns");
    expect(grouped.map((item) => item.kind)).toEqual(["user", "turnGroup", "assistant"]);
    expect(grouped[1]).toMatchObject({
      kind: "turnGroup",
      key: "turn:u1",
      reasoningCount: 2,
      toolItems: [items[2], items[3]],
    });
  });

  it("keeps the latest running turn unfolded", () => {
    const items: LiveItem[] = [user("u1"), reasoning("think1"), tool("a"), assistant("reply")];
    expect(
      groupToolCalls(items, "collapseTurns", {
        activeTurnId: "t1",
        keepLastTurnOpen: true,
      }),
    ).toEqual(items);
  });

  it("folds earlier turns while the latest turn is running", () => {
    const items: LiveItem[] = [
      user("u1"),
      reasoning("think1"),
      tool("a"),
      assistant("reply1"),
      user("u2"),
      tool("b", { type: "shell" }, "t2"),
    ];
    const grouped = groupToolCalls(items, "collapseTurns", {
      activeTurnId: "t2",
      keepLastTurnOpen: true,
    });
    expect(grouped.map((item) => item.kind)).toEqual([
      "user",
      "turnGroup",
      "assistant",
      "user",
      "tool",
    ]);
  });

  it("folds a completed turn while the next turn has not produced rows yet", () => {
    const items: LiveItem[] = [user("u1"), reasoning("think1"), tool("a"), assistant("reply")];
    const grouped = groupToolCalls(items, "collapseTurns", {
      activeTurnId: "t2",
      keepLastTurnOpen: true,
    });
    expect(grouped.map((item) => item.kind)).toEqual(["user", "turnGroup", "assistant"]);
  });
});

describe("summarizeToolGroup", () => {
  it("counts unique edited/read files and other actions", () => {
    const summary = summarizeToolGroup([
      tool("a", { type: "edit", filePath: "/a.ts" }),
      tool("b", { type: "write", filePath: "/a.ts" }),
      tool("c", { type: "read", filePath: "/b.ts" }),
      tool("d", { type: "read", filePath: "/b.ts" }),
      tool("e", { type: "shell", command: "ls" }),
      tool("f", { type: "search", query: "needle" }),
      tool("g", { type: "unknown" }),
    ]);
    expect(summary).toEqual({
      total: 7,
      editedFiles: 1,
      commands: 1,
      readFiles: 1,
      searches: 1,
      otherTools: 1,
    });
  });
});

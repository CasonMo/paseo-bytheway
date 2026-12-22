import { describe, expect, it } from "vitest";
import {
  buildIncrementText,
  buildSessionBrief,
  buildSnapshotText,
  buildSystemPrompt,
  featuresToValues,
  fetchTranscriptTail,
  toolsInjectedFromConfig,
  type PaseoApi,
  type TranscriptTail,
} from "./context";

describe("featuresToValues", () => {
  it("提取 toggle/select 的值并跳过未设置的项", () => {
    const values = featuresToValues([
      { id: "auto_accept", value: true },
      { id: "some_select", value: "high" },
      { id: "unset_select", value: null },
    ]);
    expect(values).toEqual({ auto_accept: true, some_select: "high" });
  });

  it("容忍空输入", () => {
    expect(featuresToValues(undefined)).toEqual({});
    expect(featuresToValues(null)).toEqual({});
    expect(featuresToValues([])).toEqual({});
  });
});

describe("buildSystemPrompt", () => {
  it("defers to provider permissions when no explicit provider mode is selected", () => {
    const prompt = buildSystemPrompt({
      mainAgentId: "agent-1",
      mode: "provider",
      toolsAvailable: true,
      passive: false,
      locale: "zh-CN",
    });
    expect(prompt).toContain("遵循当前 Paseo provider mode 的权限约束");
    expect(prompt).not.toContain("只读建议模式");
  });

  it("keeps an explicit plan/read-only mode explicit", () => {
    const prompt = buildSystemPrompt({
      mainAgentId: "agent-1",
      mode: "ask",
      toolsAvailable: true,
      passive: false,
      locale: "zh-CN",
    });
    expect(prompt).toContain("只读建议模式");
  });

  it("names the source agent and asks for a fresh activity check on every message", () => {
    const prompt = buildSystemPrompt({
      mainAgentId: "agent-1",
      mode: "work",
      toolsAvailable: true,
      passive: false,
      locale: "zh-CN",
    });
    expect(prompt).toContain("Source agent id: agent-1");
    expect(prompt).toContain("每次收到用户消息");
    expect(prompt).toContain("get_agent_activity");
  });

  it("explains the passive snapshot and incremental attachments", () => {
    const prompt = buildSystemPrompt({
      mainAgentId: "agent-1",
      mode: "work",
      toolsAvailable: false,
      passive: true,
      locale: "zh-CN",
    });
    expect(prompt).toContain("Source agent id: agent-1");
    expect(prompt).toContain("主会话概览");
    expect(prompt).toContain("附件");
  });

  it("defaults to English and falls back to English for non-Chinese locales", () => {
    for (const locale of [undefined, "en-US", "ja-JP", "ko-KR"]) {
      const prompt = buildSystemPrompt({
        mainAgentId: "agent-1",
        mode: "ask",
        toolsAvailable: true,
        passive: false,
        locale,
      });
      expect(prompt).toContain('You are a Paseo "ByTheWay" side-chat session');
      expect(prompt).toContain("On every user message");
      expect(prompt).toContain("read-only advice mode");
      expect(prompt).not.toMatch(/\p{Script=Han}/u);
    }
  });
});

describe("buildSessionBrief", () => {
  it("always includes session identity even without history", () => {
    const brief = buildSessionBrief({
      mainAgentId: "agent-1",
      title: "在 GitHub 查找 acme-project 相关仓库",
      cwd: "/Users/example/acme-project",
      provider: "qoder-cn",
      model: "qmodel_latest",
      tail: null,
      locale: "zh-CN",
    });
    expect(brief).toContain("主会话标题: 在 GitHub 查找 acme-project 相关仓库");
    expect(brief).toContain("工作目录: /Users/example/acme-project");
  });

  it("localizes the session identity in English", () => {
    const brief = buildSessionBrief({
      mainAgentId: "agent-1",
      title: "Investigate acme-project",
      cwd: "/Users/example/acme-project",
      provider: "qoder-cn",
      model: "qmodel_latest",
      tail: null,
      locale: "en-US",
    });
    expect(brief).toContain("Main session overview");
    expect(brief).toContain("- Main session title: Investigate acme-project");
    expect(brief).toContain("- Working directory: /Users/example/acme-project");
    expect(brief).not.toMatch(/\p{Script=Han}/u);
  });
});

describe("context snapshots", () => {
  const tail: TranscriptTail = {
    units: [
      { kind: "user", text: "Check the current plan" },
      { kind: "assistant", text: "The plan has two steps." },
      { kind: "tool", text: "- [search] acme (failed)", tier: "info" },
    ],
    endCursor: null,
  };

  it("localizes snapshots and action digests in English", () => {
    const snapshot = buildSnapshotText(tail, {
      messages: 2,
      includeDigest: true,
      passive: true,
      locale: "en-US",
    });
    expect(snapshot).toContain("Recent main-session context snapshot");
    expect(snapshot).toContain("passive sync");
    expect(snapshot).toContain("### Recent messages");
    expect(snapshot).toContain("User: Check the current plan");
    expect(snapshot).toContain("Assistant: The plan has two steps.");
    expect(snapshot).toContain("### Recent actions");
    expect(snapshot).toContain("- [search] acme (failed)");
    expect(snapshot).not.toMatch(/\p{Script=Han}/u);
  });

  it("localizes snapshots and increments in Chinese", () => {
    const snapshot = buildSnapshotText(tail, {
      messages: 2,
      includeDigest: true,
      locale: "zh-CN",
    });
    expect(snapshot).toContain("以下为主会话的最近上下文快照");
    expect(snapshot).toContain("### 最近消息");
    expect(snapshot).toContain("用户: Check the current plan");
    expect(snapshot).toContain("### 最近动作");

    const increment = buildIncrementText(tail.units, true, "zh-CN");
    expect(increment).toContain("以下为主会话的新进展");
    expect(increment).toContain("### 新动作");
  });

  it("localizes incremental updates in English", () => {
    const increment = buildIncrementText(tail.units, true, "en-US");
    expect(increment).toContain("New main-session progress (incremental update");
    expect(increment).toContain("User: Check the current plan");
    expect(increment).toContain("### New actions");
    expect(increment).not.toMatch(/\p{Script=Han}/u);
  });

  it("localizes tool action statuses when fetching a transcript", async () => {
    const paseo = fakeTimelinePaseo([
      {
        item: {
          type: "tool_call",
          callId: "call-1",
          name: "search",
          status: "failed",
          error: "failed",
          detail: { type: "search", query: "needle", content: "found" },
        },
      },
    ]);
    const en = await fetchTranscriptTail(paseo, "main", 100, "en-US");
    expect(en.units[0]?.text).toBe("- [search] needle (results) (failed)");
    const zh = await fetchTranscriptTail(paseo, "main", 100, "zh-CN");
    expect(zh.units[0]?.text).toBe("- [search] needle（有结果）（失败）");
  });
});

function fakeTimelinePaseo(entries: unknown[]): PaseoApi {
  return {
    agents: {
      ref: () => ({
        timeline: {
          refetch: async () => ({
            entries,
            endCursor: { epoch: "epoch-1", seq: 1 },
            hasNewer: false,
            staleCursor: false,
            gap: false,
            reset: false,
          }),
        },
      }),
    },
  } as unknown as PaseoApi;
}

describe("toolsInjectedFromConfig", () => {
  it("reads the current root-level daemon config shape", () => {
    expect(toolsInjectedFromConfig({ mcp: { injectIntoAgents: true } })).toBe(true);
    expect(toolsInjectedFromConfig({ mcp: { injectIntoAgents: false } })).toBe(false);
  });

  it("also accepts the legacy daemon-wrapped shape", () => {
    expect(toolsInjectedFromConfig({ daemon: { mcp: { injectIntoAgents: true } } })).toBe(true);
  });

  it("treats malformed or missing config as unavailable", () => {
    expect(toolsInjectedFromConfig(null)).toBe(false);
    expect(toolsInjectedFromConfig({})).toBe(false);
  });
});

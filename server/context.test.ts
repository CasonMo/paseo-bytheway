import { describe, expect, it } from "vitest";
import {
  buildSessionBrief,
  buildSystemPrompt,
  featuresToValues,
  toolsInjectedFromConfig,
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
    });
    expect(prompt).toContain("只读建议模式");
  });

  it("names the source agent and asks for a fresh activity check on every message", () => {
    const prompt = buildSystemPrompt({
      mainAgentId: "agent-1",
      mode: "work",
      toolsAvailable: true,
      passive: false,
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
    });
    expect(prompt).toContain("Source agent id: agent-1");
    expect(prompt).toContain("主会话概览");
    expect(prompt).toContain("附件");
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
    });
    expect(brief).toContain("主会话标题: 在 GitHub 查找 acme-project 相关仓库");
    expect(brief).toContain("工作目录: /Users/example/acme-project");
  });
});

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

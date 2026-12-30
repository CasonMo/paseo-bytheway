import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { sidekickSettings, type SidekickSettings } from "../shared/settings";
import type { ThreadRecord } from "../shared/types";

const mocks = vi.hoisted(() => ({
  threads: new Map<string, any>(),
  readAgent: vi.fn(),
}));

vi.mock("./registry", () => ({
  ensureLoaded: async () => {},
  findThreadByAgentId: (agentId: string) =>
    [...mocks.threads.values()].find((thread) => thread.agentId === agentId),
}));

vi.mock("./agent-lookup", () => ({
  readAgent: mocks.readAgent,
}));

import { registerPermissionAutoHandlers } from "./hooks";

const DENY_ALL_ZH = "侧聊权限策略为全部拒绝（可在设置中调整）";
const DENY_ALL_EN =
  "The side-chat permission policy is set to deny all (you can adjust this in settings).";
const TIMEOUT_ZH = "侧聊权限请求超时未处理，已自动拒绝（可在面板重新发起）";
const TIMEOUT_EN =
  "The side-chat permission request timed out and was denied automatically (you can retry from the panel).";

function threadRecord(locale?: string): ThreadRecord {
  return {
    id: "t1",
    mainAgentId: "main",
    workspaceId: "ws",
    agentId: "agent-1",
    title: "test",
    mode: "ask",
    provider: "codex",
    model: "gpt",
    modeId: "build",
    thinkingOptionId: null,
    featureValues: {},
    state: "open",
    stateReason: null,
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    syncCursor: null,
    ...(locale ? { locale } : {}),
  };
}

function settings(permissionPolicy: SidekickSettings["permissionPolicy"]): SidekickSettings {
  return sidekickSettings.schema.parse({
    permissionPolicy,
    permissionTimeoutReadMin: 1,
    permissionTimeoutWriteMin: 1,
  });
}

function permissionEvent() {
  return {
    agent: { id: "agent-1" },
    request: { id: "req-1", detail: { type: "edit" } },
  };
}

function setup(paseo?: ReturnType<typeof fakePaseo>) {
  let handler: ((event: any, context: any) => Promise<void>) | undefined;
  const server = {
    paseo,
    addHook: (name: string, next: (event: any, context: any) => Promise<void>) => {
      if (name === "agent.permission.before") handler = next;
      return () => {};
    },
  } as unknown as PluginServerContext;
  return { server, handler: () => handler! };
}

function fakePaseo(responses: unknown[]) {
  return {
    agents: {
      ref: () => ({
        respondToPermission: async (payload: unknown) => {
          responses.push(payload);
        },
      }),
    },
  };
}

beforeEach(() => {
  mocks.threads.clear();
  mocks.readAgent.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("registerPermissionAutoHandlers", () => {
  it.each<[string | undefined, string]>([
    ["en-US", DENY_ALL_EN],
    ["zh-CN", DENY_ALL_ZH],
    [undefined, DENY_ALL_EN],
  ])("localizes deny-all denials for %s", async (locale, expected) => {
    mocks.threads.set("t1", threadRecord(locale));
    const responses: unknown[] = [];
    const { server, handler } = setup(fakePaseo([]));
    const dispose = registerPermissionAutoHandlers(server, async () => settings("deny-all"));

    await handler()(permissionEvent(), { paseo: fakePaseo(responses) });
    dispose();

    expect(responses).toEqual([
      { requestId: "req-1", response: { behavior: "deny", message: expected } },
    ]);
  });

  it.each<[string | undefined, string]>([
    ["en-US", TIMEOUT_EN],
    ["zh-CN", TIMEOUT_ZH],
    [undefined, TIMEOUT_EN],
  ])("localizes timeout denials for %s", async (locale, expected) => {
    vi.useFakeTimers();
    mocks.threads.set("t1", threadRecord(locale));
    mocks.readAgent.mockResolvedValue({
      agent: { pendingPermissions: [{ id: "req-1" }] },
    });
    const responses: unknown[] = [];
    const { server, handler } = setup(fakePaseo(responses));
    const dispose = registerPermissionAutoHandlers(server, async () => settings("ask"));

    const caller = Proxy.revocable(fakePaseo([]), {});
    await handler()(permissionEvent(), { paseo: caller.proxy });
    caller.revoke();
    await vi.advanceTimersByTimeAsync(60_000);
    dispose();

    expect(responses).toEqual([
      { requestId: "req-1", response: { behavior: "deny", message: expected } },
    ]);
  });
});

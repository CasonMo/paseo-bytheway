import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import contribute from "../index.server";
import { threadsAsk, threadsCancel, threadsQueue } from "../shared/contracts";
import type { SidekickSettings } from "../shared/settings";
import type { ThreadRecord } from "../shared/types";
import type { PaseoApi } from "./threads";

const registryState = vi.hoisted(() => ({
  threads: new Map<string, any>(),
  requestIds: new Map<string, string>(),
  seq: 0,
}));

vi.mock("./registry", () => ({
  ensureLoaded: async () => {},
  getThread: (id: string) => registryState.threads.get(id),
  findThreadByAgentId: (id: string) =>
    [...registryState.threads.values()].find((thread) => thread.agentId === id),
  upsertThread: (record: any) => registryState.threads.set(record.id, record),
  removeThread: (id: string) => registryState.threads.delete(id),
  knownThreadIds: () => new Set(registryState.threads.keys()),
  listThreads: (mainAgentId: string) =>
    [...registryState.threads.values()].filter((thread) => thread.mainAgentId === mainAgentId),
  findLastActive: (mainAgentId: string) =>
    [...registryState.threads.values()]
      .filter((thread) => thread.mainAgentId === mainAgentId && thread.state === "open")
      .sort((left, right) => right.updatedAt - left.updatedAt)[0],
  newThreadId: () => `sk_test_${++registryState.seq}`,
  scheduleSave: () => {},
  flushSave: async () => {},
  rememberRequestId: (requestId: string, threadId: string) =>
    registryState.requestIds.set(requestId, threadId),
  lookupRequestId: (requestId: string) => registryState.requestIds.get(requestId),
}));

import { readProfiles } from "./profiles";
import {
  askThread,
  flushQueuedThread,
  queueThread,
  rebuildThread,
  rememberThreadsLocale,
} from "./threads";
import * as queued from "./queue";
import * as uploads from "./uploads";
import { refreshThreadStates } from "./thread-recovery";

const settings = {
  defaultModel: "follow",
  defaultProfileId: "",
  rememberModelConfig: false,
  attachToMain: false,
  aiTitles: false,
  titleModel: "follow",
  snapshotDepth: 0,
  contextFallback: "auto",
  includeActionDigest: false,
  maxConcurrentTotal: 8,
  busySendBehavior: "queue",
} as SidekickSettings;

interface FakeState {
  archived: string[];
  cleared: string[];
  created: unknown[];
  helperRuns: Array<{ title?: string; prompt: string }>;
  sends: number;
  lastSendOptions: unknown;
  echoes: unknown[];
  failSend: boolean;
  oldStatus: "idle" | "running";
  runningAgents?: string[];
  failArchive?: boolean;
  projectless?: boolean;
}

function threadRecord(patch: Partial<ThreadRecord> & Pick<ThreadRecord, "id">): ThreadRecord {
  const { id, ...rest } = patch;
  return {
    id,
    mainAgentId: "main",
    workspaceId: "ws",
    agentId: "old",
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
    ...rest,
  };
}

function agentSnapshot(id: string, status: "idle" | "running") {
  return {
    id,
    workspaceId: "ws",
    cwd: "example-workspace",
    provider: "codex",
    model: "gpt",
    status,
    currentModeId: "build",
    thinkingOptionId: null,
    features: [],
    options: {},
    metadata: {},
    archivedAt: null,
    labels: {},
    title: "test",
    createdAt: new Date(1).toISOString(),
    updatedAt: new Date(1).toISOString(),
  };
}

function fakePaseo(state: FakeState, agentProfiles: unknown[] = []): PaseoApi {
  const page = {
    entries: [],
    endCursor: { epoch: "epoch-1", seq: 6 },
    hasNewer: false,
    staleCursor: false,
    gap: false,
    reset: false,
  };
  const handle = (id: string) => ({
    id,
    refresh: async () => state.projectless ? null : { agent: agentSnapshot(id, state.oldStatus) },
    archive: async () => {
      if (state.failArchive) throw new Error("archive unavailable");
      state.archived.push(id);
      return { archivedAt: new Date().toISOString() };
    },
    setMetadata: async (patch: Record<string, unknown>) => {
      if (Object.values(patch).every((value) => value === null)) state.cleared.push(id);
      return patch;
    },
    send: async (_text: string, options?: unknown) => {
      state.sends += 1;
      state.lastSendOptions = options;
      if (state.failSend) throw new Error("send failed");
    },
    timeline: {
      refetch: async () => ({
        ...page,
        agent: id === "missing" ? null : {
          ...agentSnapshot(id === "mismatch" ? "other" : id, state.oldStatus),
          archivedAt: state.archived.includes(id) ? new Date(1).toISOString() : null,
        },
      }),
      append: async (item: unknown) => {
        state.echoes.push(item);
        return { item } as any;
      },
    },
  });
  return {
    agents: {
      list: async () => ({
        entries: (state.runningAgents ?? []).map((id) => ({ agent: agentSnapshot(id, "running") })),
      }),
      ref: (id: string | { id: string }) =>
        handle(typeof id === "string" ? id : id.id) as any,
    },
    workspaces: {
      ref: (workspace: unknown) => ({
        agents: {
          create: async (options: unknown) => {
            if (state.projectless) {
              expect(workspace).toMatchObject({ id: "ws", workspaceDirectory: "example-workspace" });
            }
            state.created.push(options);
            return {
              id: `created-${state.created.length}`,
              run: async (prompt: string) => {
                state.helperRuns.push({
                  title: (options as { title?: string } | undefined)?.title,
                  prompt,
                });
                return { lastMessage: "Short title" };
              },
              archive: async () => ({ archivedAt: new Date().toISOString() }),
            } as any;
          },
        },
      }),
    },
    providers: {
      listModels: async () => ({
        models: [{ id: "hidden", isSelectable: false }, { id: "other" }, { id: "default", isDefault: true }],
      }),
      listModes: async () => ({
        modes: [{ id: "build", label: "Build", colorTier: "safe" }],
      }),
    },
    config: {
      get: async () => ({ config: { agentProfiles, mcp: { injectIntoAgents: false } } }),
    },
  } as unknown as PaseoApi;
}

function resetState(): FakeState {
  return {
    archived: [],
    cleared: [],
    created: [],
    helperRuns: [],
    sends: 0,
    lastSendOptions: null,
    echoes: [],
    failSend: false,
    oldStatus: "idle",
  };
}

beforeEach(() => {
  registryState.threads.clear();
  registryState.requestIds.clear();
  registryState.seq = 0;
  queued.clear("t1");
});

describe("rebuildThread", () => {
  it("archives the replaced agent and clears its metadata after success", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    const result = await rebuildThread(fakePaseo(state), settings, "t1", "continue");
    expect(result.agentId).toBe("created-1");
    expect(state.archived).toContain("old");
    expect(state.cleared).toContain("old");
    expect(registryState.threads.get("t1")?.agentId).toBe("created-1");
  });

  it("refuses to rebuild while the old agent is running", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    state.oldStatus = "running";
    await expect(rebuildThread(fakePaseo(state), settings, "t1")).rejects.toThrow("仍在运行");
    expect(state.created).toHaveLength(0);
  });

  it("dedupes a retried rebuild with the same clientRequestId", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    const client = fakePaseo(state);
    const first = await rebuildThread(
      client,
      settings,
      "t1",
      "continue",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "req-rebuild",
    );
    const second = await rebuildThread(
      client,
      settings,
      "t1",
      "continue",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "req-rebuild",
    );
    expect(state.created).toHaveLength(1);
    expect(second.agentId).toBe(first.agentId);
  });
});

describe("saved profiles", () => {
  const profile = {
    id: "review",
    name: "Review",
    provider: "other",
    model: "group/reviewer",
    modeId: "plan",
    thinkingOptionId: "high",
    options: { fast: false, extra: { limit: 3 } },
    featureValues: { fast: true, legacy: "on" },
    systemPrompt: "test profile instruction",
    notes: "test routing note",
  };
  const input = {
    mainAgentId: "main",
    question: "hi",
    mode: "ask" as const,
    target: { kind: "new" as const },
  };
  const defaults = { ...settings, defaultProfileId: profile.id, defaultModel: "custom/model" };

  it("lists only safe fields and skips malformed and duplicate entries", async () => {
    const client = fakePaseo(resetState(), [
      { ...profile, id: " " }, { ...profile, provider: "bad/provider" },
      profile, { ...profile, name: "Duplicate" },
    ]);
    const profiles = await readProfiles(client);
    expect([...profiles.values()].map((entry) => entry.view)).toEqual([{
      id: "review", name: "Review", provider: "other", model: "group/reviewer",
      modeId: "plan", thinkingOptionId: "high", revision: expect.any(String),
    }]);
  });

  it("applies the default only when a slash command starts a new thread", async () => {
    const state = resetState();
    const client = fakePaseo(state, [profile]);
    const command = { ...input, target: { kind: "continue" as const } };
    const result = await askThread(client, defaults, command);
    expect(state.created[0]).toMatchObject({
      config: {
        provider: "other/group/reviewer",
        modeId: "plan",
        thinkingOptionId: "high",
        options: { fast: false, extra: { limit: 3 }, legacy: "on" },
        systemPrompt: expect.stringContaining(profile.systemPrompt),
      },
      labels: { "sidekick.profile": "1" },
    });
    const created = state.created[0] as { config: { systemPrompt: string } };
    expect(created.config.systemPrompt).toContain("Source agent id: main");
    expect(created.config.systemPrompt).not.toContain(profile.notes);
    const stored = registryState.threads.get(result.threadId);
    expect(stored.featureValues).toEqual({});
    expect(JSON.stringify(stored)).not.toContain(profile.systemPrompt);
    expect(result.effectiveConfig.fromProfile).toBe(true);
    const continued = await askThread(client, { ...defaults, defaultProfileId: "deleted" }, command);
    expect(continued.created).toBe(false);
    expect(continued.effectiveConfig.fromProfile).toBe(true);
    expect(state.created).toHaveLength(1);
  });

  it("allows draft overrides without writing to the profile or parent", async () => {
    const state = resetState();
    const client = fakePaseo(state, [profile]);
    const before = structuredClone(profile);
    const revision = (await readProfiles(client)).get(profile.id)!.view.revision;
    await askThread(client, { ...defaults, defaultProfileId: "missing" }, {
      ...input, profileId: profile.id, profileRevision: revision, modeId: null,
      thinkingOptionId: "low", featureValues: { fast: true },
    });
    const created = state.created[0] as { config: Record<string, unknown> };
    expect(created.config).not.toHaveProperty("modeId");
    expect(created.config).toMatchObject({
      thinkingOptionId: "low", options: { fast: true, extra: { limit: 3 }, legacy: "on" },
    });
    expect(profile).toEqual(before);
    expect(state.sends).toBe(0);
  });

  it("uses provider defaults for blank fields even on the parent model", async () => {
    const state = resetState();
    const client = fakePaseo(state, [{ id: "minimal", name: "Minimal", provider: "codex" }]);
    await askThread(client, defaults, { ...input, profileId: "minimal" });
    expect((state.created[0] as { config: unknown }).config).toEqual({
      provider: "codex/gpt", systemPrompt: expect.any(String),
    });
  });

  it("resolves a model-less profile on another provider", async () => {
    const state = resetState();
    await askThread(fakePaseo(state, [{ ...profile, model: "" }]), defaults, input);
    expect(state.created[0]).toMatchObject({ config: { provider: "other/default" } });
  });

  it("allows explicit raw model and Follow main to bypass both defaults", async () => {
    const state = resetState();
    const client = fakePaseo(state);
    await askThread(client, defaults, { ...input, model: "raw/model" });
    await askThread(client, defaults, { ...input, profileId: null });
    expect(state.created[0]).toMatchObject({ config: { provider: "raw/model" } });
    expect(state.created[1]).toMatchObject({ config: { provider: "codex/gpt", modeId: "build" } });
  });

  it("stops before creation if a profile is missing or changed", async () => {
    const state = resetState();
    const client = fakePaseo(state, [profile]);
    await expect(askThread(client, defaults, { ...input, profileId: "gone" }))
      .rejects.toThrow("profile-unavailable");
    await expect(askThread(client, defaults, { ...input, profileRevision: "0".repeat(64) }))
      .rejects.toThrow("profile-unavailable");
    expect(state.created).toHaveLength(0);
  });
});

describe("projectless workspaces", () => {
  const request = {
    mainAgentId: "main",
    question: "hi",
    mode: "ask" as const,
    target: { kind: "new" as const },
  };

  it("creates, lists, continues and rebuilds when only timeline snapshots are available", async () => {
    const state = { ...resetState(), projectless: true };
    const client = fakePaseo(state);
    const result = await askThread(client, settings, request);
    const threadId = result.threadId;
    expect(state.created[0]).not.toHaveProperty("parent");
    expect((await refreshThreadStates(client, "main"))[threadId]).toBe("idle");
    expect(registryState.threads.get(threadId).state).toBe("open");
    const continued = await askThread(client, settings, {
      ...request, target: { kind: "continue", threadId },
    });
    expect(continued.created).toBe(false);
    expect(state.sends).toBe(1);
    await rebuildThread(client, { ...settings, attachToMain: true }, threadId, "continue");
    expect(state.created[1]).toMatchObject({ parent: "main" });
  });

  it("counts running side chats omitted from the provider directory", async () => {
    const state = { ...resetState(), projectless: true };
    const client = fakePaseo(state);
    await askThread(client, settings, request);
    state.oldStatus = "running";
    await expect(askThread(client, { ...settings, maxConcurrentTotal: 1 }, request))
      .rejects.toThrow("concurrency-limit");
    expect(state.created).toHaveLength(1);
  });

  it("does not stop an open thread when an omitted snapshot cannot be read", async () => {
    const state = { ...resetState(), projectless: true };
    const client = fakePaseo(state);
    const result = await askThread(client, settings, request);
    const handle = client.agents.ref(result.agentId);
    vi.spyOn(handle.timeline, "refetch").mockRejectedValue(new Error("disconnected"));
    vi.spyOn(client.agents, "ref").mockReturnValue(handle);
    await refreshThreadStates(client, "main");
    expect(registryState.threads.get(result.threadId).state).toBe("open");
  });

  it.each(["missing", "mismatch", "archived"])(
    "rejects an unusable parent snapshot (%s)",
    async (mainAgentId) => {
      const state = { ...resetState(), projectless: true, archived: ["archived"] };
      await expect(askThread(fakePaseo(state), settings, { ...request, mainAgentId }))
        .rejects.toThrow("main-agent-missing");
      expect(state.created).toHaveLength(0);
    },
  );
});

describe("askThread", () => {
  const newThreadRequest = {
    mainAgentId: "main",
    question: "hi",
    mode: "ask" as const,
    target: { kind: "new" as const },
  };

  function textAttachment(
    options: unknown,
    title: string,
  ): { title?: string; text?: string } | undefined {
    const attachments =
      (options as { attachments?: Array<{ title?: string; text?: string }> }).attachments ?? [];
    return attachments.find((item) => item.title === title);
  }

  it("uses English prompts, titles and attachments by default", async () => {
    const state = resetState();
    const result = await askThread(fakePaseo(state), settings, newThreadRequest);
    const created = state.created[0] as {
      config: { systemPrompt: string };
      title: string;
    };
    expect(created.title).toBe("[ByTheWay] hi");
    expect(created.config.systemPrompt).toContain('You are a Paseo "ByTheWay" side-chat session');
    expect(created.config.systemPrompt).not.toMatch(/\p{Script=Han}/u);
    expect(textAttachment(created, "main-session-context.md")?.text).toContain(
      "Recent main-session context snapshot",
    );
    expect(registryState.threads.get(result.threadId)?.title).toBe("[ByTheWay] hi");
  });

  it("uses Chinese prompts, titles and attachments for zh locales", async () => {
    const state = resetState();
    await askThread(fakePaseo(state), settings, { ...newThreadRequest, locale: "zh-CN" });
    const created = state.created[0] as {
      config: { systemPrompt: string };
      title: string;
    };
    expect(created.title).toBe("[侧聊] hi");
    expect(created.config.systemPrompt).toContain("你是 Paseo「侧聊（ByTheWay）」会话");
    expect(textAttachment(created, "main-session-context.md")?.text).toContain(
      "以下为主会话的最近上下文快照",
    );
  });

  it("localizes AI title generation to the request locale", async () => {
    const state = resetState();
    const result = await askThread(
      fakePaseo(state),
      { ...settings, aiTitles: true },
      { ...newThreadRequest, locale: "en-US" },
    );
    await vi.waitFor(() => expect(state.helperRuns).toHaveLength(1));
    expect(state.helperRuns[0]?.title).toBe("[ByTheWay·Title]");
    expect(state.helperRuns[0]?.prompt).toContain("4-10 words");
    expect(state.helperRuns[0]?.prompt).not.toContain("汉字");
    await vi.waitFor(() =>
      expect(registryState.threads.get(result.threadId)?.title).toBe("Short title"),
    );
  });

  it("uses the plugin client for maintenance, AI titles and delayed cancel cleanup", async () => {
    vi.useFakeTimers();
    const sweep = vi.spyOn(uploads, "sweepStaleUploads").mockResolvedValue(undefined);
    const foreground = resetState();
    const background = resetState();
    const paseo = fakePaseo(background);
    const list = vi.spyOn(paseo.agents, "list");
    const handle = vi.fn();
    const addHook = vi.fn().mockReturnValue(() => {});
    const dispose = contribute({
      paseo,
      handle,
      addHook,
      registerSettings: () => ({
        read: async () => ({ status: "ready", values: { ...settings, aiTitles: true } }),
      }),
    } as unknown as PluginServerContext);
    const invoke = async (contract: unknown, input: unknown) => {
      const handler = handle.mock.calls.find(([registered]) => registered === contract)![1];
      const caller = Proxy.revocable(fakePaseo(foreground), {});
      const result = await handler(input, { paseo: caller.proxy });
      caller.revoke();
      return result;
    };
    try {
      const { threadId } = await invoke(threadsAsk, newThreadRequest);
      await invoke(threadsQueue, { threadId, question: "queued" });
      expect(foreground.sends).toBe(1);
      foreground.oldStatus = "running";
      await invoke(threadsCancel, { threadId });
      const turnEnded = async (id: string) => {
        for (const [name, handler] of addHook.mock.calls) {
          if (name === "agent.turn.after") {
            await handler({ agent: { id }, outcome: { kind: "completed" } }, { paseo: fakePaseo(foreground) });
          }
        }
      };
      await turnEnded("unrelated");
      expect(background.archived).toEqual([]);
      await turnEnded("created-2");
      expect(background.archived).toEqual(["created-2"]);

      await invoke(threadsCancel, { threadId });
      background.failArchive = true;
      await turnEnded("created-3");
      background.failArchive = false;
      await vi.advanceTimersByTimeAsync(90_000);

      expect(foreground.created).toHaveLength(3);
      expect(background.helperRuns).toHaveLength(1);
      expect(list).toHaveBeenCalled();
      expect(background.archived).toEqual(["created-2", "created-3"]);
    } finally {
      dispose();
      sweep.mockRestore();
      vi.useRealTimers();
    }
  });

  it("persists the latest request locale on the thread record", async () => {
    const state = resetState();
    const client = fakePaseo(state);
    const created = await askThread(client, settings, {
      ...newThreadRequest,
      locale: "en-US",
    });
    expect(registryState.threads.get(created.threadId)?.locale).toBe("en-US");

    await askThread(client, settings, {
      mainAgentId: "main",
      question: "again",
      mode: "ask",
      target: { kind: "continue", threadId: created.threadId },
      locale: "zh-CN",
    });
    expect(registryState.threads.get(created.threadId)?.locale).toBe("zh-CN");

    rememberThreadsLocale("main", "ja-JP");
    expect(registryState.threads.get(created.threadId)?.locale).toBe("ja-JP");

    await rebuildThread(
      client,
      settings,
      created.threadId,
      "rebuilt",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "en-US",
    );
    expect(registryState.threads.get(created.threadId)?.locale).toBe("en-US");
  });

  it("localizes rebuilt prompts and summaries", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    await rebuildThread(
      fakePaseo(state),
      settings,
      "t1",
      "continue",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "en-US",
    );
    const created = state.created[0] as {
      config: { systemPrompt: string };
    };
    expect(created.config.systemPrompt).toContain("Main session overview");
    expect(created.config.systemPrompt).not.toMatch(/\p{Script=Han}/u);
    expect(textAttachment(created, "main-session-context.md")?.text).toContain(
      "Recent main-session context snapshot",
    );
    expect(textAttachment(created, "previous-thread-summary.md")?.text).toContain(
      "Side-chat history summary before rebuild",
    );
  });

  it("does not advance the passive cursor when send fails", async () => {
    registryState.threads.set(
      "t1",
      threadRecord({ id: "t1", syncCursor: { epoch: "epoch-1", seq: 5 } }),
    );
    const state = resetState();
    state.failSend = true;
    await expect(
      askThread(fakePaseo(state), settings, {
        mainAgentId: "main",
        question: "hi",
        mode: "ask",
        target: { kind: "continue", threadId: "t1" },
        clientRequestId: "req-fail",
      }),
    ).rejects.toThrow("send failed");
    expect(registryState.threads.get("t1")?.syncCursor).toEqual({ epoch: "epoch-1", seq: 5 });
  });

  it("advances the passive cursor after a successful send", async () => {
    registryState.threads.set(
      "t1",
      threadRecord({ id: "t1", syncCursor: { epoch: "epoch-1", seq: 5 } }),
    );
    const state = resetState();
    await askThread(fakePaseo(state), settings, {
      mainAgentId: "main",
      question: "hi",
      mode: "ask",
      target: { kind: "continue", threadId: "t1" },
    });
    expect(registryState.threads.get("t1")?.syncCursor).toEqual({ epoch: "epoch-1", seq: 6 });
  });

  it("dedupes a retried continue with the same clientRequestId", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    const client = fakePaseo(state);
    const input = {
      mainAgentId: "main",
      question: "hi",
      mode: "ask" as const,
      target: { kind: "continue" as const, threadId: "t1" },
      clientRequestId: "req-once",
    };
    const first = await askThread(client, settings, input);
    const second = await askThread(client, settings, input);
    expect(state.sends).toBe(1);
    expect(second.threadId).toBe(first.threadId);
  });

  it("honors an explicit activeTurnBehavior override", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    state.oldStatus = "running";
    const client = fakePaseo(state);
    await askThread(client, settings, {
      mainAgentId: "main",
      question: "interrupt",
      mode: "ask",
      target: { kind: "continue", threadId: "t1" },
      activeTurnBehavior: "interrupt",
      clientRequestId: "req-interrupt",
    });
    expect((state.lastSendOptions as { activeTurnBehavior?: string }).activeTurnBehavior).toBe(
      "interrupt",
    );
    await askThread(client, settings, {
      mainAgentId: "main",
      question: "queue",
      mode: "ask",
      target: { kind: "continue", threadId: "t1" },
      activeTurnBehavior: "queue",
      clientRequestId: "req-queue",
    });
    expect((state.lastSendOptions as { activeTurnBehavior?: string }).activeTurnBehavior).toBe(
      "queue",
    );
  });

  it("dispatches an idle queue before the caller expires and returns the enqueue position", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    const caller = Proxy.revocable(fakePaseo(state), {});

    const result = await queueThread(caller.proxy, settings, "t1", "queued");
    caller.revoke();
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(result.position).toBe(1);
    expect(state.sends).toBe(1);
    expect(queued.list("t1")).toHaveLength(0);
  });

  it("dispatches only one of two simultaneous idle submissions per turn", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    const client = fakePaseo(state);
    const [first, second] = await Promise.all([
      queueThread(client, settings, "t1", "first"),
      queueThread(client, settings, "t1", "second"),
    ]);
    expect(state.sends).toBe(1);
    expect(queued.list("t1").map((item) => item.id)).toEqual([second.id]);
    expect(registryState.requestIds.has(`queue:${first.id}`)).toBe(true);
    await flushQueuedThread(client, settings, "t1");
    expect(state.sends).toBe(2);
    expect(queued.list("t1")).toHaveLength(0);
  });

  it("rejects a new idle submission at the concurrency limit without leaving a duplicate", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = { ...resetState(), runningAgents: ["other"] };
    const client = fakePaseo(state);
    const limited = { ...settings, maxConcurrentTotal: 1 };
    await expect(queueThread(client, limited, "t1", "first")).rejects.toThrow("concurrency-limit");
    expect(state.sends).toBe(0);
    expect(queued.list("t1")).toHaveLength(0);

    state.runningAgents = [];
    await queueThread(client, limited, "t1", "retry");
    expect(state.sends).toBe(1);
  });

  it("keeps an older queued message when the limit rejects a new submission", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = { ...resetState(), runningAgents: ["other"] };
    const client = fakePaseo(state);
    const older = queued.enqueue("t1", "older");
    await expect(queueThread(client, { ...settings, maxConcurrentTotal: 1 }, "t1", "new"))
      .rejects.toThrow("concurrency-limit");
    expect(queued.list("t1").map((item) => item.id)).toEqual([older.id]);
  });

  it("rejects both concurrent submissions if the side agent was archived", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = { ...resetState(), projectless: true, archived: ["old"] };
    const client = fakePaseo(state);
    const results = await Promise.allSettled([
      queueThread(client, settings, "t1", "first"),
      queueThread(client, settings, "t1", "second"),
    ]);
    expect(results.map((result) => result.status)).toEqual(["rejected", "rejected"]);
    expect(state.sends).toBe(0);
    expect(queued.list("t1")).toHaveLength(0);
  });

  it("keeps the message queued if a turn starts during dispatch", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    let reads = 0;
    const state: FakeState = {
      ...resetState(),
      get oldStatus() {
        return reads++ === 0 ? "idle" : "running";
      },
    };
    const client = fakePaseo(state);
    const item = await queueThread(client, { ...settings, busySendBehavior: "interrupt" }, "t1", "new");
    expect(state.sends).toBe(0);
    expect(queued.list("t1").map((entry) => entry.id)).toEqual([item.id]);
  });

  it("flushes plugin-queued messages one at a time", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    state.oldStatus = "running";
    const client = fakePaseo(state);
    expect((await queueThread(client, settings, "t1", "first")).position).toBe(1);
    expect((await queueThread(client, settings, "t1", "second")).position).toBe(2);
    expect(queued.list("t1")).toHaveLength(2);
    expect(state.sends).toBe(0);

    state.oldStatus = "idle";
    await flushQueuedThread(client, settings, "t1");
    expect(state.sends).toBe(1);
    expect(queued.list("t1")).toHaveLength(1);

    await flushQueuedThread(client, settings, "t1");
    expect(state.sends).toBe(2);
    expect(queued.list("t1")).toHaveLength(0);
  });

  it("preserves the request locale through the plugin queue", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    state.oldStatus = "running";
    const client = fakePaseo(state);
    await queueThread(client, settings, "t1", "queued", undefined, undefined, "en-US");
    expect(queued.list("t1")).toHaveLength(1);

    state.oldStatus = "idle";
    await flushQueuedThread(client, settings, "t1");
    const sendOptions = state.lastSendOptions as {
      attachments?: Array<{ title?: string; text?: string }>;
    };
    const context = sendOptions.attachments?.find(
      (item) => item.title === "main-session-context.md",
    );
    expect(context?.text).toContain("Recent main-session context snapshot");
  });
});

describe("image echo", () => {
  const image = {
    kind: "image" as const,
    fileName: "a.png",
    mimeType: "image/png",
    data: "aGVsbG8=",
  };

  it("appends a server fallback echo after a continue send", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    await askThread(fakePaseo(state), settings, {
      mainAgentId: "main",
      question: "look",
      attachments: [image],
      mode: "ask",
      target: { kind: "continue", threadId: "t1" },
    });
    expect(state.echoes).toHaveLength(1);
    const item = state.echoes[0] as any;
    expect(item.type).toBe("plugin");
    expect(item.kind).toBe("bytheway-images");
    expect(item.data.images[0].fileName).toBe("a.png");
    expect(item.data.images[0].dataUrl).toContain("data:image/png;base64,");
  });

  it("uses the client-provided thumbnail when supplied", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    const echoImages = {
      images: [{ fileName: "a.png", mimeType: "image/png", dataUrl: "data:image/jpeg;base64,thumb" }],
    };
    await askThread(fakePaseo(state), settings, {
      mainAgentId: "main",
      question: "look",
      attachments: [image],
      echoImages,
      mode: "ask",
      target: { kind: "continue", threadId: "t1" },
    });
    expect((state.echoes[0] as any).data).toEqual(echoImages);
  });

  it("appends after creating a new thread", async () => {
    const state = resetState();
    await askThread(fakePaseo(state), settings, {
      mainAgentId: "main",
      question: "look",
      attachments: [image],
      mode: "ask",
      target: { kind: "new" },
    });
    expect(state.echoes).toHaveLength(1);
  });

  it("appends after rebuilding a thread", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    const echoImages = {
      images: [{ fileName: "a.png", mimeType: "image/png", dataUrl: "data:image/jpeg;base64,thumb" }],
    };
    await rebuildThread(
      fakePaseo(state),
      settings,
      "t1",
      "look",
      undefined,
      undefined,
      undefined,
      undefined,
      [image],
      undefined,
      echoImages,
    );
    expect(state.echoes).toHaveLength(1);
    expect((state.echoes[0] as any).data).toEqual(echoImages);
  });

  it("carries the echo through the plugin queue", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    state.oldStatus = "running";
    const client = fakePaseo(state);
    const echoImages = {
      images: [{ fileName: "q.png", mimeType: "image/png", dataUrl: "data:image/png;base64,q" }],
    };
    await queueThread(client, settings, "t1", "queued image", [image], echoImages);
    expect(state.echoes).toHaveLength(0);
    state.oldStatus = "idle";
    await flushQueuedThread(client, settings, "t1");
    expect(state.echoes).toHaveLength(1);
    expect((state.echoes[0] as any).data).toEqual(echoImages);
  });
});

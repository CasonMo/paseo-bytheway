import { beforeEach, describe, expect, it, vi } from "vitest";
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

import { askThread, flushQueuedThread, queueThread, rebuildThread } from "./threads";
import * as queued from "./queue";

const settings = {
  defaultModel: "follow",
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
  sends: number;
  lastSendOptions: unknown;
  echoes: unknown[];
  failSend: boolean;
  oldStatus: "idle" | "running";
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

function fakePaseo(state: FakeState): PaseoApi {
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
    refresh: async () => ({ agent: agentSnapshot(id, state.oldStatus) }),
    archive: async () => {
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
      refetch: async () => page,
      append: async (item: unknown) => {
        state.echoes.push(item);
        return { item } as any;
      },
    },
  });
  return {
    agents: {
      list: async () => ({ entries: [] }),
      ref: (id: string | { id: string }) =>
        handle(typeof id === "string" ? id : id.id) as any,
    },
    workspaces: {
      ref: () => ({
        agents: {
          create: async (options: unknown) => {
            state.created.push(options);
            return { id: `created-${state.created.length}` } as any;
          },
        },
      }),
    },
    providers: {
      listModes: async () => ({
        modes: [{ id: "build", label: "Build", colorTier: "safe" }],
      }),
    },
    config: {
      get: async () => ({ config: { mcp: { injectIntoAgents: false } } }),
    },
  } as unknown as PaseoApi;
}

function resetState(): FakeState {
  return {
    archived: [],
    cleared: [],
    created: [],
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

describe("askThread", () => {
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

  it("flushes plugin-queued messages one at a time", async () => {
    registryState.threads.set("t1", threadRecord({ id: "t1" }));
    const state = resetState();
    state.oldStatus = "running";
    const client = fakePaseo(state);
    await queueThread(client, settings, "t1", "first");
    await queueThread(client, settings, "t1", "second");
    await new Promise((resolve) => setTimeout(resolve, 20));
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

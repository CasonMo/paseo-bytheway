import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaseoApi } from "./thread-metadata";

const registryState = vi.hoisted(() => ({
  threads: new Map<string, any>(),
}));

vi.mock("./registry", () => ({
  ensureLoaded: async () => {},
  getThread: (id: string) => registryState.threads.get(id),
  upsertThread: (record: any) => registryState.threads.set(record.id, record),
  knownThreadIds: () => new Set(registryState.threads.keys()),
  listThreads: () => [],
}));

vi.mock("./uploads", () => ({
  sweepStaleUploads: async () => {},
}));

import { recoverThreadsFromAgents } from "./thread-recovery";

function agent(patch: {
  id: string;
  threadId: string;
  archivedAt?: string | null;
  title?: string;
}) {
  return {
    id: patch.id,
    workspaceId: "ws",
    provider: "codex",
    model: "gpt",
    status: "idle",
    currentModeId: "build",
    thinkingOptionId: null,
    features: [],
    options: {},
    metadata: {},
    archivedAt: patch.archivedAt ?? null,
    labels: {
      sidekick: "1",
      "sidekick.thread": patch.threadId,
      "sidekick.main": "main",
    },
    title: patch.title ?? "test",
    createdAt: new Date(1).toISOString(),
    updatedAt: new Date(2).toISOString(),
  };
}

function fakePaseo(entries: Array<{ agent: ReturnType<typeof agent> }>): PaseoApi {
  return {
    agents: {
      list: async () => ({ entries }),
      ref: () => ({}) as any,
    },
  } as unknown as PaseoApi;
}

beforeEach(() => {
  registryState.threads.clear();
});

describe("recoverThreadsFromAgents", () => {
  it("does not resurrect archived side threads", async () => {
    await recoverThreadsFromAgents(
      fakePaseo([
        { agent: agent({ id: "old", threadId: "sk_old", archivedAt: "2026-01-01T00:00:00Z" }) },
      ]),
    );
    expect(registryState.threads.size).toBe(0);
  });

  it("recovers an active side thread from labels", async () => {
    await recoverThreadsFromAgents(
      fakePaseo([{ agent: agent({ id: "active", threadId: "sk_active", title: "Active title" }) }]),
    );
    expect(registryState.threads.get("sk_active")?.agentId).toBe("active");
    expect(registryState.threads.get("sk_active")?.state).toBe("open");
  });
});

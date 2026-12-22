import type { ThreadRuntimeStatus } from "../shared/contracts";
import { agentFeatureValues, sameFeatureValues } from "../shared/controls";
import type { ThreadRecord } from "../shared/types";
import { THREAD_TITLE_PREFIX } from "../shared/thread-title";
import * as registry from "./registry";
import {
  clearThreadMetadata,
  mergeThreadMetadata,
  metadataBoolean,
  metadataCursor,
  metadataString,
  META_MAIN_AGENT_ID,
  META_PINNED,
  META_THREAD_ID,
  META_TITLE,
  type AgentSnapshot,
  type PaseoApi,
} from "./thread-metadata";
import { timelineAgent } from "./agent-lookup";
import { sweepStaleUploads } from "./uploads";

const HELPER_STALE_MS = 10 * 60_000;
const MAINTENANCE_INTERVAL_MS = 30 * 60_000;
const UPLOAD_SWEEP_INTERVAL_MS = 6 * 60 * 60_000;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function agentTimestamp(agent: AgentSnapshot): number {
  return Date.parse(String(agent.updatedAt ?? "")) || 0;
}

/** 清扫：有 sidekick 标签但注册表无记录、或已被新 agent 取代的旧 agent（非 running）。 */
export async function reapOrphans(paseo: PaseoApi): Promise<void> {
  try {
    await registry.ensureLoaded();
    await recoverThreadsFromAgents(paseo);
    const listing = await paseo.agents.list({
      filter: { labels: { sidekick: "1" }, includeArchived: false },
    });
    for (const entry of listing.entries) {
      const threadId = entry.agent.labels?.["sidekick.thread"];
      const record = threadId ? registry.getThread(threadId) : undefined;
      if (record?.agentId === entry.agent.id) continue;
      if (entry.agent.status === "running") continue;
      try {
        await paseo.agents.ref(entry.agent.id).archive();
        await clearThreadMetadata(paseo, entry.agent.id);
        console.log(`[bytheway] reaped orphan agent ${entry.agent.id}`);
      } catch {
        // best effort
      }
    }

    const helpers = await paseo.agents.list({
      filter: { labels: { sidekick: "helper" }, includeArchived: false },
      includeBackground: true,
    });
    const cutoff = Date.now() - HELPER_STALE_MS;
    for (const entry of helpers.entries) {
      if (entry.agent.status === "running") continue;
      const updatedAt = agentTimestamp(entry.agent);
      if (updatedAt > 0 && updatedAt < cutoff) {
        try {
          await paseo.agents.ref(entry.agent.id).archive();
          console.log(`[bytheway] reaped stale helper agent ${entry.agent.id}`);
        } catch {
          // best effort
        }
      }
    }
  } catch (error) {
    console.error("[bytheway] reaper failed", message(error));
  }
}

interface RecoveryCandidate {
  agent: AgentSnapshot;
  threadId: string;
  mainAgentId: string;
}

function preferredCandidate(left: RecoveryCandidate, right: RecoveryCandidate): RecoveryCandidate {
  const leftArchived = Boolean(left.agent.archivedAt);
  const rightArchived = Boolean(right.agent.archivedAt);
  if (leftArchived !== rightArchived) return leftArchived ? right : left;
  return agentTimestamp(left.agent) >= agentTimestamp(right.agent) ? left : right;
}

/** 从带 sidekick 标签和 metadata 的 agent 恢复丢失的线程注册表记录。 */
export async function recoverThreadsFromAgents(paseo: PaseoApi): Promise<void> {
  try {
    await registry.ensureLoaded();
    const listing = await paseo.agents.list({
      filter: { labels: { sidekick: "1" }, includeArchived: true },
      includeBackground: true,
    });
    const known = registry.knownThreadIds();
    const candidates = new Map<string, RecoveryCandidate>();
    for (const entry of listing.entries) {
      const agent = entry.agent;
      // 已归档的历史侧聊不主动恢复，避免每次启动把旧线程重新灌进列表。
      if (agent.archivedAt) continue;
      const metaThreadId = metadataString(agent, META_THREAD_ID);
      const threadId = agent.labels?.["sidekick.thread"] ?? metaThreadId;
      if (!threadId || known.has(threadId)) continue;
      const mainAgentId =
        metadataString(agent, META_MAIN_AGENT_ID) ?? agent.labels?.["sidekick.main"] ?? null;
      if (!mainAgentId || !agent.workspaceId) continue;
      const candidate = { agent, threadId, mainAgentId };
      const existing = candidates.get(threadId);
      candidates.set(threadId, existing ? preferredCandidate(existing, candidate) : candidate);
    }

    for (const { agent, threadId, mainAgentId } of candidates.values()) {
      const title =
        metadataString(agent, META_TITLE) ?? agent.title ?? `${THREAD_TITLE_PREFIX.en} ${agent.id}`;
      const record: ThreadRecord = {
        id: threadId,
        mainAgentId,
        workspaceId: agent.workspaceId!,
        agentId: agent.id,
        title,
        mode: /plan|read.?only/i.test(`${agent.currentModeId ?? ""} ${title}`)
          ? "ask"
          : "work",
        fromProfile: agent.labels?.["sidekick.profile"] === "1",
        provider: agent.provider,
        model: agent.model ?? "",
        modeId: agent.currentModeId ?? null,
        thinkingOptionId: agent.thinkingOptionId ?? null,
        featureValues: agentFeatureValues(agent),
        state: "open",
        stateReason: null,
        pinned: metadataBoolean(agent, META_PINNED) ?? false,
        createdAt: Date.parse(String(agent.createdAt ?? "")) || Date.now(),
        updatedAt: agentTimestamp(agent) || Date.now(),
        syncCursor: metadataCursor(agent),
        contextBriefVersion: 0,
      };
      registry.upsertThread(record);
      known.add(threadId);
      console.log(`[bytheway] recovered thread ${threadId} from agent ${agent.id}`);
    }
  } catch (error) {
    console.error("[bytheway] thread recovery failed", message(error));
  }
}

/** 列表前批量刷状态：先用 agents.list 批量映射，仅对遗漏的会话单独查询。 */
export async function refreshThreadStates(
  paseo: PaseoApi,
  mainAgentId: string,
): Promise<Record<string, ThreadRuntimeStatus>> {
  const statuses: Record<string, ThreadRuntimeStatus> = {};
  const threads = registry.listThreads(mainAgentId);
  if (threads.length === 0) return statuses;

  let agentsById = new Map<string, AgentSnapshot>();
  try {
    const listing = await paseo.agents.list({
      filter: { labels: { sidekick: "1" }, includeArchived: true },
      includeBackground: true,
    });
    agentsById = new Map(listing.entries.map((entry) => [entry.agent.id, entry.agent]));
  } catch {
    for (const thread of threads) {
      statuses[thread.id] = thread.state === "open" ? "idle" : "closed";
    }
    return statuses;
  }

  for (const thread of threads) {
    if (thread.state !== "open") {
      statuses[thread.id] = "closed";
      continue;
    }
    let agent = agentsById.get(thread.agentId);
    if (!agent) {
      try {
        agent = (await timelineAgent(paseo.agents.ref(thread.agentId))) ?? undefined;
      } catch {
        // A failed read cannot tell us whether this thread has been archived.
        statuses[thread.id] = "idle";
        continue;
      }
      if (registry.getThread(thread.id) !== thread) continue;
    }
    if (!agent) {
      registry.upsertThread({ ...thread, state: "stopped", stateReason: "会话不存在" });
      statuses[thread.id] = "closed";
      continue;
    }
    if (agent.archivedAt) {
      registry.upsertThread({ ...thread, state: "stopped", stateReason: "已归档" });
      statuses[thread.id] = "closed";
      continue;
    }

    const merged = mergeThreadMetadata(thread, agent);
    const actualModeId = agent.currentModeId ?? merged.modeId;
    const actualThinkingOptionId = agent.thinkingOptionId ?? null;
    const actualFeatures = agentFeatureValues(agent);
    const modeDrifted = actualModeId !== merged.modeId;
    const thinkingDrifted = actualThinkingOptionId !== merged.thinkingOptionId;
    const featuresDrifted =
      Object.keys(actualFeatures).length > 0 &&
      !sameFeatureValues(actualFeatures, merged.featureValues);
    if (merged !== thread || modeDrifted || thinkingDrifted || featuresDrifted) {
      registry.upsertThread({
        ...merged,
        modeId: actualModeId,
        thinkingOptionId: actualThinkingOptionId,
        featureValues: featuresDrifted ? actualFeatures : merged.featureValues,
        updatedAt: Date.now(),
      });
    }
    statuses[thread.id] = agent.status;
  }
  return statuses;
}

/** 启动后跑一次，并定时清孤儿/附件；返回清理函数。 */
export function startThreadMaintenance(paseo: PaseoApi): () => void {
  let disposed = false;
  let lastSweep = 0;
  const run = (): void => {
    if (disposed) return;
    void (async () => {
      await reapOrphans(paseo);
      if (disposed || Date.now() - lastSweep < UPLOAD_SWEEP_INTERVAL_MS) return;
      lastSweep = Date.now();
      await sweepStaleUploads(undefined, undefined, registry.knownThreadIds()).catch(() => {});
    })();
  };
  const initial = setTimeout(run, 0);
  const timer = setInterval(run, MAINTENANCE_INTERVAL_MS);
  return () => {
    disposed = true;
    clearTimeout(initial);
    clearInterval(timer);
  };
}

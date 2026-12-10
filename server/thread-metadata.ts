import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { TimelineSyncCursor, ThreadRecord } from "../shared/types";

export type PaseoApi = PluginHandlerContext["paseo"];
type AgentHandle = ReturnType<PaseoApi["agents"]["ref"]>;
export type AgentSnapshot = NonNullable<Awaited<ReturnType<AgentHandle["refresh"]>>>["agent"];
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export const META_THREAD_ID = "bytheway.threadId";
export const META_MAIN_AGENT_ID = "bytheway.mainAgentId";
export const META_TITLE = "bytheway.title";
export const META_PINNED = "bytheway.pinned";
export const META_SYNC_CURSOR = "bytheway.syncCursor";
export const META_UPDATED_AT = "bytheway.updatedAt";

type MetadataRecord = Pick<
  ThreadRecord,
  "id" | "mainAgentId" | "title" | "pinned" | "syncCursor" | "updatedAt"
>;

export function threadMetadata(record: MetadataRecord): Record<string, JsonValue> {
  return {
    [META_THREAD_ID]: record.id,
    [META_MAIN_AGENT_ID]: record.mainAgentId,
    [META_TITLE]: record.title,
    [META_PINNED]: record.pinned,
    [META_SYNC_CURSOR]: record.syncCursor as JsonValue,
    [META_UPDATED_AT]: record.updatedAt,
  };
}

export function metadataString(
  agent: AgentSnapshot | null | undefined,
  key: string,
): string | null {
  const value = agent?.metadata?.[key];
  return typeof value === "string" ? value : null;
}

export function metadataBoolean(
  agent: AgentSnapshot | null | undefined,
  key: string,
): boolean | null {
  const value = agent?.metadata?.[key];
  return typeof value === "boolean" ? value : null;
}

export function metadataNumber(
  agent: AgentSnapshot | null | undefined,
  key: string,
): number | null {
  const value = agent?.metadata?.[key];
  return typeof value === "number" ? value : null;
}

export function metadataCursor(
  agent: AgentSnapshot | null | undefined,
): TimelineSyncCursor | null {
  const value = agent?.metadata?.[META_SYNC_CURSOR];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const epoch = (value as { epoch?: unknown }).epoch;
  const seq = (value as { seq?: unknown }).seq;
  if (typeof epoch !== "string" || epoch.length === 0) return null;
  if (typeof seq !== "number" || !Number.isFinite(seq)) return null;
  return { epoch, seq };
}

export function mergeThreadMetadata(thread: ThreadRecord, agent: AgentSnapshot): ThreadRecord {
  const metadataUpdatedAt = metadataNumber(agent, META_UPDATED_AT);
  const metadataIsNewer = metadataUpdatedAt === null || metadataUpdatedAt >= thread.updatedAt;
  const title = metadataIsNewer ? metadataString(agent, META_TITLE) : null;
  const pinned = metadataIsNewer ? metadataBoolean(agent, META_PINNED) : null;
  const mainAgentId = metadataString(agent, META_MAIN_AGENT_ID);
  const syncCursor = metadataIsNewer
    ? metadataCursor(agent) ?? thread.syncCursor
    : thread.syncCursor;
  const next: ThreadRecord = {
    ...thread,
    title: title ?? thread.title,
    pinned: pinned ?? thread.pinned,
    mainAgentId: mainAgentId ?? thread.mainAgentId,
    syncCursor,
  };
  const changed =
    next.title !== thread.title ||
    next.pinned !== thread.pinned ||
    next.mainAgentId !== thread.mainAgentId ||
    next.syncCursor !== thread.syncCursor;
  return changed ? next : thread;
}

export async function writeThreadMetadata(paseo: PaseoApi, thread: ThreadRecord): Promise<void> {
  try {
    await paseo.agents.ref(thread.agentId).setMetadata(threadMetadata(thread));
  } catch {
    // metadata 是恢复用冗余；写失败不影响主流程
  }
}

/** 重建/删除后清掉旧 agent 的恢复标记，避免它再次被 recover 成线程。 */
export async function clearThreadMetadata(paseo: PaseoApi, agentId: string): Promise<void> {
  try {
    await paseo.agents.ref(agentId).setMetadata({
      [META_THREAD_ID]: null,
      [META_MAIN_AGENT_ID]: null,
      [META_TITLE]: null,
      [META_PINNED]: null,
      [META_SYNC_CURSOR]: null,
      [META_UPDATED_AT]: null,
    });
  } catch {
    // best effort
  }
}

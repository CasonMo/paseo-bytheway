import { readAgent, workspaceAgents, type AgentLookup } from "./agent-lookup";
import type { OutgoingImage } from "../shared/attachments";
import type { TimelineSyncCursor } from "../shared/types";
import type { UploadedFileAttachment } from "./uploads";
import {
  threadMetadata,
  type JsonValue,
  type PaseoApi,
} from "./thread-metadata";

export type OutgoingTextAttachment = {
  type: "text";
  mimeType: "text/plain";
  title: string;
  text: string;
};
export type OutgoingAttachment = OutgoingTextAttachment | UploadedFileAttachment;

export interface SpawnSideAgentInput {
  workspaceId: string;
  workspaceSnapshot: AgentLookup | null;
  threadId: string;
  mainAgentId: string;
  fromProfile?: boolean;
  provider: string;
  model: string;
  modeId: string | null;
  thinkingOptionId: string | null;
  featureValues: Record<string, unknown>;
  systemPrompt: string;
  prompt: string;
  messageId: string;
  images: OutgoingImage[];
  attachments: OutgoingAttachment[];
  title: string;
  pinned: boolean;
  syncCursor: TimelineSyncCursor | null;
  updatedAt: number;
  attachToMain: boolean;
}

export interface SpawnedSideAgent {
  agentId: string;
  snapshot: AgentLookup | null;
}

/** create/rebuild 共用的 agent 创建入口，保证 labels、metadata、附件和 parent 行为一致。 */
export async function spawnSideAgent(
  paseo: PaseoApi,
  input: SpawnSideAgentInput,
): Promise<SpawnedSideAgent> {
  const metadata = threadMetadata({
    id: input.threadId,
    mainAgentId: input.mainAgentId,
    title: input.title,
    pinned: input.pinned,
    syncCursor: input.syncCursor,
    updatedAt: input.updatedAt,
  }) as Record<string, JsonValue>;
  const agents = workspaceAgents(paseo, input.workspaceId, input.workspaceSnapshot);
  const handle = await agents.create({
    config: {
      provider: input.model ? `${input.provider}/${input.model}` : input.provider,
      ...(input.modeId ? { modeId: input.modeId } : {}),
      ...(input.thinkingOptionId ? { thinkingOptionId: input.thinkingOptionId } : {}),
      ...(Object.keys(input.featureValues).length > 0 ? { options: input.featureValues } : {}),
      systemPrompt: input.systemPrompt,
    },
    title: input.title,
    prompt: input.prompt,
    clientMessageId: input.messageId,
    ...(input.images.length > 0 ? { images: input.images } : {}),
    ...(input.attachments.length > 0 ? { attachments: input.attachments } : {}),
    labels: {
      sidekick: "1",
      ...(input.fromProfile ? { "sidekick.profile": "1" } : {}),
      "sidekick.thread": input.threadId,
      "sidekick.main": input.mainAgentId,
    },
    metadata,
    ...(input.attachToMain ? { parent: input.mainAgentId } : {}),
  });
  const snapshot = await readAgent(paseo.agents.ref(handle.id)).catch(() => null);
  return { agentId: handle.id, snapshot };
}

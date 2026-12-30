import { createHash, randomUUID } from "node:crypto";
import { readAgent, timelineAgent, workspaceAgents, type AgentLookup } from "./agent-lookup";
import { getProfile, profileUnavailable } from "./profiles";
import { profileModel } from "../shared/profile-model";
import { promptCopy } from "./prompt-markers";
import { stripThreadTitlePrefix } from "../shared/thread-title";
import {
  attachmentFallbackText,
  splitImages,
  type UserAttachment,
} from "../shared/attachments";
import type { SidekickSettings } from "../shared/settings";
import type { ThreadMode, ThreadRecord } from "../shared/types";
import { bythewayError, parseBythewayError } from "../shared/errors";
import { splitModel, type EffectiveAgentConfig } from "../shared/model-configs";
import {
  resolveSendBehavior,
  type AppliedBehavior,
  type BusySendBehavior,
} from "../shared/send-behavior";
import { inheritedThinkingOptionId, resolveRequestedThinkingOptionId } from "../shared/thinking";
import {
  agentFeatureValues,
  defaultProviderModeId,
  inheritedProviderModeId,
  threadModeForProviderMode,
} from "../shared/controls";
import {
  buildIncrementText,
  buildSessionBrief,
  buildSnapshotText,
  buildSystemPrompt,
  detectToolsAvailable,
  fetchTranscriptAfter,
  fetchTranscriptTail,
  PASSIVE_SNAPSHOT_BUDGET,
  PASSIVE_SNAPSHOT_MESSAGES,
} from "./context";
import * as registry from "./registry";
import * as queued from "./queue";
import { appendImageEcho } from "./image-echo";
import { removeThreadUploads, saveMessageAttachments } from "./uploads";
import {
  clearThreadMetadata,
  writeThreadMetadata,
  type PaseoApi,
} from "./thread-metadata";
import {
  spawnSideAgent,
  type OutgoingAttachment,
  type OutgoingTextAttachment,
} from "./thread-spawn";
import type { ImageEchoData } from "../shared/image-echo";

export type { PaseoApi } from "./thread-metadata";

const TITLE_MAX = 60;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 同一 clientRequestId 派生同一 messageId，重试时由 daemon 去重。 */
function messageIdForRequest(clientRequestId?: string): string {
  if (!clientRequestId) return randomUUID();
  const hex = createHash("sha256").update(clientRequestId).digest("hex").slice(0, 32).split("");
  hex[12] = "4";
  hex[16] = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8).join("")}-${hex.slice(8, 12).join("")}-${hex
    .slice(12, 16)
    .join("")}-${hex.slice(16, 20).join("")}-${hex.slice(20, 32).join("")}`;
}

function truncateOneLine(text: string, max = TITLE_MAX): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length <= max ? oneLine : `${oneLine.slice(0, max)}…`;
}

function textAttachment(title: string, text: string): OutgoingTextAttachment {
  return { type: "text", mimeType: "text/plain", title, text };
}

function effectiveConfigFromThread(thread: ThreadRecord): EffectiveAgentConfig {
  return {
    fromProfile: thread.fromProfile,
    provider: thread.provider,
    model: thread.model,
    modeId: thread.modeId,
    thinkingOptionId: thread.thinkingOptionId,
    featureValues: thread.featureValues,
  };
}

async function promptModeForProviderMode(
  paseo: PaseoApi,
  provider: string,
  modeId: string | null,
): Promise<ThreadMode | "provider"> {
  if (!modeId) return "provider";
  const result = await paseo.providers.listModes(provider).catch(() => null);
  const mode = result?.modes?.find((entry) => entry.id === modeId);
  return mode ? threadModeForProviderMode(mode) : "provider";
}

interface ContextModeInfo {
  toolsAvailable: boolean;
  passive: boolean;
}

async function resolveContextMode(paseo: PaseoApi, settings: SidekickSettings): Promise<ContextModeInfo> {
  const toolsAvailable = await detectToolsAvailable(paseo);
  const passive = !toolsAvailable && settings.contextFallback === "auto";
  return { toolsAvailable, passive };
}

/* ------------------------------------------------------------------ */
/* 并发门控                                                              */
/* ------------------------------------------------------------------ */

async function assertConcurrency(paseo: PaseoApi, settings: SidekickSettings): Promise<void> {
  const running = new Set<string>();
  try {
    const listing = await paseo.agents.list({
      filter: { labels: { sidekick: "1" }, statuses: ["running"], includeArchived: false },
    });
    for (const { agent } of listing.entries) running.add(agent.id);
  } catch {
    return; // 列表失败不阻塞发送
  }
  for (const id of registry.knownThreadIds()) {
    if (running.size >= settings.maxConcurrentTotal) break;
    const thread = registry.getThread(id);
    if (!thread?.timelineLookup || thread.state !== "open" || running.has(thread.agentId)) continue;
    const agent = await timelineAgent(paseo.agents.ref(thread.agentId)).catch(() => null);
    if (agent?.status === "running" && !agent.archivedAt) running.add(agent.id);
  }
  if (running.size >= settings.maxConcurrentTotal) {
    throw bythewayError(
      "concurrency-limit",
      `侧聊总并发已达上限（${settings.maxConcurrentTotal}），请等待现有侧聊完成`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* 核心操作                                                              */
/* ------------------------------------------------------------------ */

export interface AskInput {
  mainAgentId: string;
  question: string;
  attachments?: UserAttachment[];
  mode: ThreadMode;
  target: { kind: "continue"; threadId?: string } | { kind: "new" };
  profileId?: string | null;
  profileRevision?: string;
  model?: string;
  modeId?: string | null;
  thinkingOptionId?: string | null;
  featureValues?: Record<string, unknown>;
  activeTurnBehavior?: BusySendBehavior;
  requireIdle?: boolean;
  continuationOf?: string;
  clientRequestId?: string;
  echoImages?: ImageEchoData;
  locale?: string;
}

export interface AskResult {
  threadId: string;
  agentId: string;
  created: boolean;
  /** 实际生效的发送方式：send=普通发送，queue=排队，interrupt=打断了运行中的回答。 */
  behavior: AppliedBehavior;
  /** 实际使用的模型控制项；仅由 RPC 层决定是否写入模型配置记忆。 */
  effectiveConfig: EffectiveAgentConfig;
}

export async function askThread(
  paseo: PaseoApi,
  settings: SidekickSettings,
  input: AskInput,
  backgroundPaseo = paseo,
): Promise<AskResult> {
  await registry.ensureLoaded();

  if (input.clientRequestId) {
    const knownId = registry.lookupRequestId(input.clientRequestId);
    const known = knownId ? registry.getThread(knownId) : undefined;
    if (known) {
      return {
        threadId: known.id,
        agentId: known.agentId,
        created: false,
        behavior: "send",
        effectiveConfig: effectiveConfigFromThread(known),
      };
    }
  }

  const mainRef = await readAgent(paseo.agents.ref(input.mainAgentId));
  if (!mainRef || mainRef.agent.archivedAt) {
    throw bythewayError("main-agent-missing", "主会话不存在或已不可用");
  }
  const main = mainRef.agent;
  if (!main.workspaceId) {
    throw bythewayError("main-workspace-missing", "主会话没有所属 workspace，无法创建旁路会话");
  }

  const contextMode = await resolveContextMode(paseo, settings);
  if (input.target.kind === "continue") {
    const thread = input.target.threadId
      ? registry.getThread(input.target.threadId)
      : registry.findLastActive(input.mainAgentId);
    if (thread) {
      if (thread.state !== "open") {
        throw bythewayError(
          "thread-stopped",
          "该侧聊已停止：可「重建并继续」，或用 /btw-new 新开线程",
        );
      }
      const result = await continueThread(paseo, settings, thread, input, contextMode);
      if (input.clientRequestId) registry.rememberRequestId(input.clientRequestId, result.threadId);
      return result;
    }
  }

  await assertConcurrency(paseo, settings);
  const requested = input.model?.trim();
  const profileId = input.profileId === undefined && !requested
    ? settings.defaultProfileId
    : input.profileId;
  const profile = profileId ? await getProfile(paseo, profileId, input.profileRevision) : null;
  const configured = settings.defaultModel.trim();
  const useDefaultModel = input.profileId !== null && configured !== "follow";
  const override = splitModel(requested || (useDefaultModel ? configured : ""));
  const provider = profile?.view.provider ?? override.provider ?? main.provider;
  let model = override.model || main.model || "";
  if (profile) {
    model = profileModel(profile.view, main);
    if (!model) {
      const { models } = await paseo.providers.listModels(provider);
      model = profileModel(profile.view, main, models);
    }
    if (!model || model.length > 200) throw profileUnavailable();
  }

  // An unset profile field uses the provider default, even on the parent's model.
  const defaultMode = profile ? profile.view.modeId : inheritedProviderModeId(provider, model, main);
  const defaultThinking = profile
    ? profile.view.thinkingOptionId
    : inheritedThinkingOptionId(provider, model, main);
  const featureValues = profile
    ? { ...profile.options, ...input.featureValues }
    : input.featureValues ?? (provider === main.provider ? agentFeatureValues(main) : {});
  const record = await createThread(paseo, settings, {
    mainAgentId: input.mainAgentId,
    workspaceId: main.workspaceId,
    main: mainRef,
    provider,
    model,
    mode: input.mode,
    modeId: input.modeId === undefined ? defaultMode : input.modeId,
    thinkingOptionId: resolveRequestedThinkingOptionId(input.thinkingOptionId, defaultThinking),
    featureValues,
    fromProfile: Boolean(profile),
    profilePrompt: profile?.systemPrompt,
    question: input.question,
    attachments: input.attachments,
    echoImages: input.echoImages,
    contextMode,
    seedFromAgentId: input.continuationOf ?? null,
    messageId: messageIdForRequest(input.clientRequestId),
    locale: input.locale,
  });
  maybeGenerateTitle(backgroundPaseo, settings, record, mainRef, input.locale);
  if (input.clientRequestId) registry.rememberRequestId(input.clientRequestId, record.id);
  return {
    threadId: record.id,
    agentId: record.agentId,
    created: true,
    behavior: "send",
    effectiveConfig: effectiveConfigFromThread(record),
  };
}

async function continueThread(
  paseo: PaseoApi,
  settings: SidekickSettings,
  thread: ThreadRecord,
  input: AskInput,
  contextMode: ContextModeInfo,
): Promise<AskResult> {
  const handle = paseo.agents.ref(thread.agentId);
  const snapshot = await readAgent(handle);
  const agent = snapshot?.agent;
  if (!agent || agent.archivedAt) {
    registry.upsertThread({
      ...thread,
      state: "stopped",
      stateReason: "会话已归档或不存在",
      updatedAt: Date.now(),
    });
    throw bythewayError(
      "thread-stopped",
      "该侧聊已停止：可「重建并继续」，或用 /btw-new 新开线程",
    );
  }

  const busy = agent.status === "running";
  if (busy && input.requireIdle) throw bythewayError("thread-running", "侧聊仍在运行");
  // 运行中按设置排队，或打断当前回答后发送。
  const behavior = resolveSendBehavior(
    busy,
    input.activeTurnBehavior ?? settings.busySendBehavior,
  );
  if (!busy) await assertConcurrency(paseo, settings);

  if (input.model) {
    const desired = splitModel(input.model);
    if (desired.provider && desired.provider !== thread.provider) {
      throw bythewayError(
        "provider-locked",
        "已有侧聊不能切换 provider：请用 /btw-new 新开线程再选其它 provider",
      );
    }
  }

  const attachments: OutgoingAttachment[] = [];
  let nextBriefVersion = thread.contextBriefVersion ?? 0;
  if (nextBriefVersion < 1) {
    const mainRef = await readAgent(paseo.agents.ref(thread.mainAgentId)).catch(() => null);
    const main = mainRef?.agent;
    attachments.push(
      textAttachment(
        "main-session-brief.md",
        buildSessionBrief({
          mainAgentId: thread.mainAgentId,
          title: main?.title ?? null,
          cwd: main?.cwd ?? null,
          provider: main?.provider ?? null,
          model: main?.model ?? null,
          locale: input.locale,
        }),
      ),
    );
    nextBriefVersion = 1;
  }
  let nextSyncCursor: ThreadRecord["syncCursor"] = thread.syncCursor;
  let syncCursorChanged = false;
  if (contextMode.passive) {
    const appendSnapshot = async (): Promise<void> => {
      const tail = await fetchTranscriptTail(paseo, thread.mainAgentId, 100, input.locale);
      attachments.push(
        textAttachment(
          "main-session-context.md",
          buildSnapshotText(tail, {
            messages: PASSIVE_SNAPSHOT_MESSAGES,
            includeDigest: settings.includeActionDigest,
            budget: PASSIVE_SNAPSHOT_BUDGET,
            passive: true,
            locale: input.locale,
          }),
        ),
      );
      nextSyncCursor = tail.endCursor;
      syncCursorChanged = true;
    };
    try {
      if (!thread.syncCursor) {
        await appendSnapshot();
      } else {
        const delta = await fetchTranscriptAfter(
          paseo,
          thread.mainAgentId,
          thread.syncCursor,
          100,
          input.locale,
        );
        if (delta.staleCursor || delta.gap || delta.reset || delta.hasNewer) {
          await appendSnapshot();
        } else {
          const increment = buildIncrementText(
            delta.units,
            settings.includeActionDigest,
            input.locale,
          );
          if (increment) attachments.push(textAttachment("main-session-update.md", increment));
          if (delta.endCursor) {
            nextSyncCursor = delta.endCursor;
            syncCursorChanged = true;
          }
        }
      }
    } catch (error) {
      console.error("[bytheway] passive sync failed", message(error));
    }
  }

  const userAttachments = input.attachments ?? [];
  const images = splitImages(userAttachments);
  const messageId = messageIdForRequest(input.clientRequestId);
  if (userAttachments.length > 0) {
    attachments.push(...(await saveMessageAttachments(thread.id, messageId, userAttachments)));
  }
  const question = input.question || attachmentFallbackText(userAttachments);

  const sendOptions = {
    messageId,
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(behavior !== "send" ? { activeTurnBehavior: behavior } : {}),
  };
  await handle.send(question, sendOptions);
  if (images.length > 0) {
    await appendImageEcho(paseo, thread.agentId, input.echoImages, userAttachments);
  }

  const after = await readAgent(handle).catch(() => null);
  const updated = after?.agent ?? agent;
  const nextModel = updated.model ?? thread.model;
  const nextModeId = updated.currentModeId ?? thread.modeId;
  const nextThinkingOptionId = updated.thinkingOptionId ?? null;
  const actualFeatureValues = agentFeatureValues(updated);
  const nextFeatureValues =
    Object.keys(actualFeatureValues).length > 0 ? actualFeatureValues : thread.featureValues;
  const promptMode = await promptModeForProviderMode(paseo, thread.provider, nextModeId);
  const nextThreadMode = promptMode === "provider" ? input.mode : promptMode;

  const nextThread = {
    ...thread,
    mode: nextThreadMode,
    model: nextModel,
    modeId: nextModeId,
    thinkingOptionId: nextThinkingOptionId,
    featureValues: nextFeatureValues,
    syncCursor: syncCursorChanged ? nextSyncCursor : thread.syncCursor,
    contextBriefVersion: nextBriefVersion,
    locale: input.locale ?? thread.locale,
    updatedAt: Date.now(),
  };
  registry.upsertThread(nextThread);
  await writeThreadMetadata(paseo, nextThread);
  console.log(
    `[bytheway] thread ${thread.id} ${nextThreadMode !== thread.mode ? `mode switched to ${nextThreadMode}` : "continued"} (${behavior})`,
  );
  return {
    threadId: thread.id,
    agentId: thread.agentId,
    created: false,
    behavior,
    effectiveConfig: effectiveConfigFromThread(nextThread),
  };
}

interface CreateThreadInput {
  mainAgentId: string;
  main: AgentLookup;
  workspaceId: string;
  provider: string;
  model: string;
  mode: ThreadMode;
  modeId: string | null;
  thinkingOptionId: string | null;
  fromProfile: boolean;
  profilePrompt?: string;
  featureValues: Record<string, unknown>;
  question: string;
  attachments?: UserAttachment[];
  echoImages?: ImageEchoData;
  contextMode: ContextModeInfo;
  seedFromAgentId: string | null;
  messageId: string;
  locale?: string;
}

function composeSystemPrompt(
  input: {
    mainAgentId: string;
    mode: ThreadMode | "provider";
    toolsAvailable: boolean;
    passive: boolean;
    locale?: string;
  },
  contextBlocks: readonly string[],
): string {
  return [buildSystemPrompt(input), ...contextBlocks].filter(Boolean).join("\n\n");
}

async function createThread(
  paseo: PaseoApi,
  settings: SidekickSettings,
  input: CreateThreadInput,
): Promise<ThreadRecord> {
  const threadId = registry.newThreadId();
  const promptMode = await promptModeForProviderMode(paseo, input.provider, input.modeId);
  const effectiveThreadMode = promptMode === "provider" ? input.mode : promptMode;
  const copy = promptCopy(input.locale);
  const contextBlocks: string[] = [];
  const attachments: OutgoingAttachment[] = [];
  let syncCursor: ThreadRecord["syncCursor"] = null;
  let tail: Awaited<ReturnType<typeof fetchTranscriptTail>> | null = null;
  const needHistory = input.contextMode.passive || settings.snapshotDepth > 0;
  try {
    tail = await fetchTranscriptTail(
      paseo,
      input.mainAgentId,
      needHistory ? 100 : 8,
      input.locale,
    );
  } catch (error) {
    console.error("[bytheway] snapshot build failed", message(error));
  }
  contextBlocks.push(
    buildSessionBrief({
      mainAgentId: input.mainAgentId,
      title: input.main.agent.title ?? null,
      cwd: input.main.agent.cwd ?? null,
      provider: input.main.agent.provider,
      model: input.main.agent.model ?? null,
      tail,
      locale: input.locale,
    }),
  );
  if (tail && input.contextMode.passive) {
    attachments.push(
      textAttachment(
        "main-session-context.md",
        buildSnapshotText(tail, {
          messages: PASSIVE_SNAPSHOT_MESSAGES,
          includeDigest: settings.includeActionDigest,
          budget: PASSIVE_SNAPSHOT_BUDGET,
          passive: true,
          locale: input.locale,
        }),
      ),
    );
    syncCursor = tail.endCursor;
  } else if (tail && settings.snapshotDepth > 0) {
    attachments.push(
      textAttachment(
        "main-session-context.md",
        buildSnapshotText(tail, {
          messages: settings.snapshotDepth,
          includeDigest: settings.includeActionDigest,
          locale: input.locale,
        }),
      ),
    );
  }

  const userAttachments = input.attachments ?? [];
  const images = splitImages(userAttachments);
  const messageId = input.messageId;
  if (userAttachments.length > 0) {
    attachments.push(...(await saveMessageAttachments(threadId, messageId, userAttachments)));
  }
  const question = input.question || attachmentFallbackText(userAttachments);

  // 接续线程（换模型/模式后新开）：让新线程先读取旧线程的上下文
  if (input.seedFromAgentId) {
    if (input.contextMode.toolsAvailable) {
      contextBlocks.push(copy.continuationPrompt(input.seedFromAgentId));
    } else {
      try {
        const tail = await fetchTranscriptTail(paseo, input.seedFromAgentId, 80, input.locale);
        contextBlocks.push(
          `${copy.previousThreadSummary}${copy.continuationSummarySuffix}\n\n${buildSnapshotText(tail, {
            messages: 10,
            includeDigest: settings.includeActionDigest,
            budget: PASSIVE_SNAPSHOT_BUDGET,
            passive: true,
            locale: input.locale,
          })}`,
        );
      } catch (error) {
        console.error("[bytheway] continuation digest failed", message(error));
      }
    }
  }
  const systemPrompt = composeSystemPrompt(
    {
      mainAgentId: input.mainAgentId,
      mode: promptMode,
      toolsAvailable: input.contextMode.toolsAvailable,
      passive: input.contextMode.passive,
      locale: input.locale,
    },
    input.profilePrompt ? [input.profilePrompt, ...contextBlocks] : contextBlocks,
  );
  const prompt = question;

  const now = Date.now();
  const title = `${copy.titlePrefix} ${truncateOneLine(question)}`;
  const spawned = await spawnSideAgent(paseo, {
    workspaceId: input.workspaceId,
    workspaceSnapshot: input.main,
    threadId,
    fromProfile: input.fromProfile,
    mainAgentId: input.mainAgentId,
    provider: input.provider,
    model: input.model,
    modeId: input.modeId,
    thinkingOptionId: input.thinkingOptionId,
    featureValues: input.featureValues,
    systemPrompt,
    prompt,
    messageId,
    images,
    attachments,
    title,
    pinned: false,
    syncCursor,
    updatedAt: now,
    attachToMain: settings.attachToMain,
  });

  const createdSnapshot = spawned.snapshot;
  const actualModeId = createdSnapshot?.agent.currentModeId ?? input.modeId;
  const actualFeatures = createdSnapshot
    ? agentFeatureValues(createdSnapshot.agent)
    : {};
  const recordFeatureValues =
    input.fromProfile || Object.keys(actualFeatures).length > 0 ? actualFeatures : input.featureValues;
  const record: ThreadRecord = {
    id: threadId,
    mainAgentId: input.mainAgentId,
    workspaceId: input.workspaceId,
    agentId: spawned.agentId,
    fromProfile: input.fromProfile,
    timelineLookup: createdSnapshot?.fromTimeline ?? input.main.fromTimeline,
    title,
    mode: effectiveThreadMode,
    provider: input.provider,
    model: input.model,
    modeId: actualModeId,
    thinkingOptionId: input.thinkingOptionId,
    featureValues: recordFeatureValues,
    state: "open",
    stateReason: null,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    syncCursor,
    contextBriefVersion: 1,
    locale: input.locale,
  };
  registry.upsertThread(record);
  if (images.length > 0) {
    await appendImageEcho(paseo, record.agentId, input.echoImages, userAttachments);
  }
  console.log(
    `[bytheway] thread ${threadId} created (agent ${spawned.agentId}, mode=${input.mode})`,
  );
  return record;
}

/**
 * 异步为线程生成简短标题：创建隐藏的临时 agent，用线程同款 provider/model 生成；
 * 仅在用户未手动改名（标题仍是最初的截断提问）时覆盖。
 */
function maybeGenerateTitle(
  paseo: PaseoApi,
  settings: SidekickSettings,
  record: ThreadRecord,
  workspaceSnapshot: AgentLookup,
  locale?: string,
): void {
  if (!settings.aiTitles) return;
  const copy = promptCopy(locale);
  const threadId = record.id;
  const baseTitle = record.title;
  const question = stripThreadTitlePrefix(baseTitle);

  // 标题生成模型：follow = 线程同款；或 "provider/model"
  const requestedTitleModel = settings.titleModel.trim();
  let titleProvider = record.provider;
  let titleModel = record.model;
  if (requestedTitleModel && requestedTitleModel !== "follow") {
    const slash = requestedTitleModel.indexOf("/");
    if (slash > 0) {
      titleProvider = requestedTitleModel.slice(0, slash);
      titleModel = requestedTitleModel.slice(slash + 1);
    } else {
      titleModel = requestedTitleModel;
    }
  }

  void (async () => {
    try {
      const helper = await workspaceAgents(paseo, record.workspaceId, workspaceSnapshot).create({
        config: { provider: titleModel ? `${titleProvider}/${titleModel}` : titleProvider },
        title: copy.titleHelperTitle,
        labels: { sidekick: "helper" },
        background: true,
      });
      try {
        const result = await helper.run(copy.titlePrompt(question), { timeoutMs: 60_000 });
        const raw = (result.lastMessage ?? "").split("\n")[0]?.trim() ?? "";
        const title = raw
          .replace(/^[“”"'「」【\s]+|[“”"'「」【\s]+$/g, "")
          .slice(0, copy.titleMaxChars);
        const current = registry.getThread(threadId);
        if (title && current && current.title === baseTitle) {
          const nextThread = { ...current, title };
          registry.upsertThread(nextThread);
          void writeThreadMetadata(paseo, nextThread);
          console.log(`[bytheway] thread ${threadId} title generated (${title.length} chars)`);
        }
      } finally {
        void helper.archive().catch(() => {});
      }
    } catch (error) {
      console.error("[bytheway] title generation failed", message(error));
    }
  })();
}

/* ------------------------------------------------------------------ */
/* 其它操作                                                              */
/* ------------------------------------------------------------------ */

export async function archiveThread(paseo: PaseoApi, threadId: string): Promise<void> {
  await registry.ensureLoaded();
  const thread = registry.getThread(threadId);
  if (!thread) throw bythewayError("thread-not-found", "线程不存在");
  queued.clear(threadId);
  try {
    await paseo.agents.ref(thread.agentId).archive();
  } catch (error) {
    console.error("[bytheway] archive agent failed", message(error));
  }
  registry.upsertThread({ ...thread, state: "stopped", stateReason: "已停止", updatedAt: Date.now() });
}

export async function removeThread(paseo: PaseoApi, threadId: string): Promise<void> {
  await registry.ensureLoaded();
  const thread = registry.getThread(threadId);
  if (!thread) return;
  queued.clear(threadId);
  try {
    await paseo.agents.ref(thread.agentId).archive();
  } catch {
    // best effort
  }
  await clearThreadMetadata(paseo, thread.agentId);
  registry.removeThread(threadId);
  await removeThreadUploads(threadId).catch(() => {});
}

export async function renameThread(paseo: PaseoApi, threadId: string, title: string): Promise<void> {
  await registry.ensureLoaded();
  const thread = registry.getThread(threadId);
  if (!thread) throw bythewayError("thread-not-found", "线程不存在");
  const nextThread = { ...thread, title: truncateOneLine(title, 120), updatedAt: Date.now() };
  registry.upsertThread(nextThread);
  await writeThreadMetadata(paseo, nextThread);
}

export async function pinThread(paseo: PaseoApi, threadId: string, pinned: boolean): Promise<void> {
  await registry.ensureLoaded();
  const thread = registry.getThread(threadId);
  if (!thread) throw bythewayError("thread-not-found", "线程不存在");
  const nextThread = { ...thread, pinned, updatedAt: Date.now() };
  registry.upsertThread(nextThread);
  await writeThreadMetadata(paseo, nextThread);
}

export async function rebuildThread(
  paseo: PaseoApi,
  settings: SidekickSettings,
  threadId: string,
  question?: string,
  modelOverride?: string,
  thinkingOverride?: string | null,
  modeOverride?: string | null,
  featureValuesOverride?: Record<string, unknown>,
  userAttachments?: UserAttachment[],
  clientRequestId?: string,
  echoImages?: ImageEchoData,
  locale?: string,
): Promise<{ threadId: string; agentId: string; effectiveConfig: EffectiveAgentConfig }> {
  await registry.ensureLoaded();
  if (clientRequestId) {
    const knownId = registry.lookupRequestId(clientRequestId);
    const known = knownId ? registry.getThread(knownId) : undefined;
    if (known) {
      return {
        threadId: known.id,
        agentId: known.agentId,
        effectiveConfig: effectiveConfigFromThread(known),
      };
    }
  }
  const thread = registry.getThread(threadId);
  if (!thread) throw bythewayError("thread-not-found", "线程不存在");
  const copy = promptCopy(locale);

  const contextMode = await resolveContextMode(paseo, settings);
  let provider = thread.provider;
  let model = thread.model;
  if (modelOverride) {
    const slash = modelOverride.indexOf("/");
    if (slash > 0) {
      provider = modelOverride.slice(0, slash);
      model = modelOverride.slice(slash + 1);
    } else {
      model = modelOverride;
    }
  }

  // 跟随主会话：线程没记录思考档或换过模型时，从主会话重新继承；features 按 provider 继承
  const mainRef = await readAgent(paseo.agents.ref(thread.mainAgentId)).catch(() => null);
  const main = mainRef?.agent ?? null;
  const fallbackThinkingOptionId =
    provider === thread.provider && model === thread.model
      ? thread.thinkingOptionId
      : main
        ? inheritedThinkingOptionId(provider, model, main)
        : null;
  const nextThinkingOptionId = resolveRequestedThinkingOptionId(
    thinkingOverride,
    fallbackThinkingOptionId,
  );
  const inheritedFeatureValues = main && provider === main.provider ? agentFeatureValues(main) : {};
  const fallbackFeatureValues =
    provider === thread.provider && model === thread.model
      ? thread.featureValues
      : inheritedFeatureValues;
  const nextFeatureValues =
    featureValuesOverride !== undefined ? featureValuesOverride : fallbackFeatureValues;
  let nextModeId: string | null;
  if (modeOverride !== undefined) {
    nextModeId = modeOverride;
  } else if (thread.modeId) {
    nextModeId = thread.modeId;
  } else {
    const modes = await paseo.providers.listModes(provider).catch(() => null);
    nextModeId = defaultProviderModeId(modes?.modes ?? []);
  }

  const oldAgentId = thread.agentId;
  const oldSnapshot = await readAgent(paseo.agents.ref(oldAgentId)).catch(() => null);
  if (oldSnapshot?.agent.status === "running") {
    throw bythewayError("thread-running", "该侧聊仍在运行，请先停止再重建");
  }
  await assertConcurrency(paseo, settings);
  const promptMode = await promptModeForProviderMode(paseo, provider, nextModeId);
  const nextThreadMode = promptMode === "provider" ? thread.mode : promptMode;
  const effectiveQuestion =
    question?.trim() ||
    (userAttachments?.length ? attachmentFallbackText(userAttachments) : "");
  const contextBlocks: string[] = [];
  const attachments: OutgoingAttachment[] = [];
  let nextSyncCursor: ThreadRecord["syncCursor"] = null;
  let briefTail: Awaited<ReturnType<typeof fetchTranscriptTail>> | null = null;
  try {
    briefTail = await fetchTranscriptTail(
      paseo,
      thread.mainAgentId,
      contextMode.passive || settings.snapshotDepth > 0 ? 100 : 8,
      locale,
    );
  } catch (error) {
    console.error("[bytheway] rebuild brief failed", message(error));
  }
  contextBlocks.push(
    buildSessionBrief({
      mainAgentId: thread.mainAgentId,
      title: main?.title ?? null,
      cwd: main?.cwd ?? null,
      provider: main?.provider ?? null,
      model: main?.model ?? null,
      tail: briefTail,
      locale,
    }),
  );
  if (contextMode.toolsAvailable) {
    if (briefTail && settings.snapshotDepth > 0) {
      attachments.push(
        textAttachment(
          "main-session-context.md",
          buildSnapshotText(briefTail, {
            messages: settings.snapshotDepth,
            includeDigest: settings.includeActionDigest,
            locale,
          }),
        ),
      );
    }
    contextBlocks.push(copy.rebuildPrompt(oldAgentId));
  } else {
    if (briefTail) {
      attachments.push(
        textAttachment(
          "main-session-context.md",
          buildSnapshotText(briefTail, {
            messages: PASSIVE_SNAPSHOT_MESSAGES,
            includeDigest: settings.includeActionDigest,
            budget: PASSIVE_SNAPSHOT_BUDGET,
            passive: true,
            locale,
          }),
        ),
      );
      nextSyncCursor = briefTail.endCursor;
    }
    try {
      const tail = await fetchTranscriptTail(paseo, oldAgentId, 80, locale);
      attachments.push(
        textAttachment(
          "previous-thread-summary.md",
          `${copy.rebuiltThreadSummary}${copy.rebuiltSummarySuffix}\n\n${buildSnapshotText(tail, {
            messages: PASSIVE_SNAPSHOT_MESSAGES,
            includeDigest: settings.includeActionDigest,
            budget: PASSIVE_SNAPSHOT_BUDGET,
            passive: true,
            locale,
          })}`,
        ),
      );
    } catch (error) {
      console.error("[bytheway] rebuild digest failed", message(error));
    }
  }
  const systemPrompt = composeSystemPrompt(
    {
      mainAgentId: thread.mainAgentId,
      mode: promptMode,
      toolsAvailable: contextMode.toolsAvailable,
      passive: contextMode.passive,
      locale,
    },
    contextBlocks,
  );
  const seed =
    effectiveQuestion ||
    (contextMode.toolsAvailable ? copy.emptyRebuildSummary : copy.emptyRebuildWait);

  const images = splitImages(userAttachments ?? []);
  const messageId = messageIdForRequest(clientRequestId);
  if ((userAttachments ?? []).length > 0) {
    attachments.push(...(await saveMessageAttachments(thread.id, messageId, userAttachments ?? [])));
  }

  const now = Date.now();
  const workspaceSnapshot = mainRef?.agent.workspaceId === thread.workspaceId ? mainRef : oldSnapshot;
  const spawned = await spawnSideAgent(paseo, {
    workspaceId: thread.workspaceId,
    workspaceSnapshot,
    threadId: thread.id,
    fromProfile: thread.fromProfile,
    mainAgentId: thread.mainAgentId,
    provider,
    model,
    modeId: nextModeId,
    thinkingOptionId: nextThinkingOptionId,
    featureValues: nextFeatureValues,
    systemPrompt,
    prompt: seed,
    messageId,
    images,
    attachments,
    title: thread.title,
    pinned: thread.pinned,
    syncCursor: nextSyncCursor,
    updatedAt: now,
    attachToMain: settings.attachToMain,
  });

  const createdSnapshot = spawned.snapshot;
  const actualModeId = createdSnapshot?.agent.currentModeId ?? nextModeId;
  const actualFeatures = createdSnapshot
    ? agentFeatureValues(createdSnapshot.agent)
    : {};
  const record: ThreadRecord = {
    ...thread,
    agentId: spawned.agentId,
    timelineLookup: createdSnapshot?.fromTimeline ?? workspaceSnapshot?.fromTimeline,
    mode: nextThreadMode,
    provider,
    model,
    modeId: actualModeId,
    thinkingOptionId: nextThinkingOptionId,
    featureValues: Object.keys(actualFeatures).length > 0 ? actualFeatures : nextFeatureValues,
    state: "open",
    stateReason: null,
    updatedAt: now,
    syncCursor: nextSyncCursor,
    contextBriefVersion: 1,
    locale: locale ?? thread.locale,
  };
  registry.upsertThread(record);
  if (clientRequestId) registry.rememberRequestId(clientRequestId, record.id);
  if (images.length > 0) {
    await appendImageEcho(paseo, record.agentId, echoImages, userAttachments ?? []);
  }
  await paseo.agents.ref(oldAgentId).archive().catch((error) => {
    console.error("[bytheway] archive replaced agent failed", message(error));
  });
  await clearThreadMetadata(paseo, oldAgentId);
  console.log(`[bytheway] thread ${thread.id} rebuilt (agent ${spawned.agentId})`);
  return {
    threadId: thread.id,
    agentId: spawned.agentId,
    effectiveConfig: effectiveConfigFromThread(record),
  };
}

const cancelHelperTimers = new Map<string, ReturnType<typeof setTimeout>>();

export async function archiveCancelHelper(paseo: PaseoApi, agentId: string): Promise<void> {
  const timer = cancelHelperTimers.get(agentId);
  if (!timer) return;
  try {
    await paseo.agents.ref(agentId).archive();
  } catch {
    return;
  }
  clearTimeout(timer);
  cancelHelperTimers.delete(agentId);
}

export async function cancelThread(
  paseo: PaseoApi,
  threadId: string,
  locale?: string,
  backgroundPaseo = paseo,
): Promise<{ requested: boolean; note: string }> {
  await registry.ensureLoaded();
  const thread = registry.getThread(threadId);
  if (!thread) throw bythewayError("thread-not-found", "线程不存在");
  const copy = promptCopy(locale);
  const snapshot = await readAgent(paseo.agents.ref(thread.agentId));
  if (!snapshot || snapshot.agent.status !== "running") {
    return {
      requested: false,
      note: bythewayError("not-running", "侧聊当前不在运行中").message,
    };
  }
  try {
    const helper = await workspaceAgents(paseo, thread.workspaceId, snapshot).create({
      config: { provider: thread.model ? `${thread.provider}/${thread.model}` : thread.provider },
      title: copy.cancelHelperTitle,
      prompt: copy.cancelHelperPrompt(thread.agentId),
      labels: { sidekick: "helper" },
      background: true,
    });
    const helperId = helper.id;
    const timer = setTimeout(() => {
      cancelHelperTimers.delete(helperId);
      void backgroundPaseo.agents.ref(helperId).archive().catch(() => {});
    }, 90_000);
    cancelHelperTimers.set(helperId, timer);
  } catch (error) {
    return {
      requested: false,
      note: bythewayError("cancel-helper-failed", `辅助取消发起失败：${message(error)}`).message,
    };
  }
  return { requested: true, note: "已发起取消请求（实验性）；5 秒未生效请在标签页中停止" };
}

function openQueueThread(threadId: string): ThreadRecord {
  const thread = registry.getThread(threadId);
  if (!thread) throw bythewayError("thread-not-found", "线程不存在");
  if (thread.state !== "open") {
    throw bythewayError(
      "thread-stopped",
      "该侧聊已停止：可「重建并继续」，或用 /btw-new 新开线程",
    );
  }
  return thread;
}

export async function queueThread(
  paseo: PaseoApi,
  settings: SidekickSettings,
  threadId: string,
  question: string,
  attachments?: UserAttachment[],
  echoImages?: ImageEchoData,
  locale?: string,
): Promise<{ id: string; position: number }> {
  await registry.ensureLoaded();
  openQueueThread(threadId);
  const item = queued.enqueue(threadId, question, attachments, echoImages, locale);
  const position = queued.list(threadId).length;
  await flushQueuedThread(paseo, settings, threadId, item.id);
  return { id: item.id, position };
}

const queueFlushes = new Map<string, Promise<boolean>>();

/** 串行发送插件队列的队首；宿主 queue 会把多条合并到一轮，这里一次只发一条。 */
export async function flushQueuedThread(
  paseo: PaseoApi,
  settings: SidekickSettings,
  threadId: string,
  submittedId?: string,
): Promise<void> {
  const previous = queueFlushes.get(threadId);
  const dispatch = async () => {
    const sent = await previous?.catch(() => false);
    if (sent && submittedId) return true;
    return dispatchQueuedHead(paseo, settings, threadId);
  };
  const current = dispatch();
  queueFlushes.set(threadId, current);
  try {
    await current;
  } catch (error) {
    const code = parseBythewayError(message(error))?.code;
    if (code === "thread-running") return;
    if (submittedId && code) {
      queued.remove(threadId, submittedId);
      throw error;
    }
    console.error("[bytheway] queued send failed", threadId, code ?? "send-failed");
  } finally {
    if (queueFlushes.get(threadId) === current) queueFlushes.delete(threadId);
  }
}

async function dispatchQueuedHead(
  paseo: PaseoApi,
  settings: SidekickSettings,
  threadId: string,
): Promise<boolean> {
  await registry.ensureLoaded();
  const thread = openQueueThread(threadId);
  const snapshot = await readAgent(paseo.agents.ref(thread.agentId)).catch(() => null);
  if (snapshot?.agent.status === "running") return false;
  const item = queued.takeFirst(threadId);
  if (!item) return false;
  try {
    await askThread(paseo, settings, {
      mainAgentId: thread.mainAgentId,
      question: item.question,
      attachments: item.attachments,
      echoImages: item.echoImages,
      mode: thread.mode,
      target: { kind: "continue", threadId },
      requireIdle: true,
      clientRequestId: `queue:${item.id}`,
      locale: item.locale,
    });
    return true;
  } catch (error) {
    queued.requeueFront(threadId, item);
    throw error;
  }
}

export async function removeQueuedThread(paseo: PaseoApi, threadId: string, itemId: string): Promise<boolean> {
  await registry.ensureLoaded();
  const thread = registry.getThread(threadId);
  if (!thread) throw bythewayError("thread-not-found", "线程不存在");
  return queued.remove(threadId, itemId);
}

/** 记录主会话下各线程的最新 App locale，供无请求上下文的权限钩子使用。 */
export function rememberThreadsLocale(mainAgentId: string, locale?: string): void {
  if (!locale) return;
  for (const thread of registry.listThreads(mainAgentId)) {
    if (thread.state !== "open" || thread.locale === locale) continue;
    registry.upsertThread({ ...thread, locale });
  }
}

export async function promoteQueuedThread(
  paseo: PaseoApi,
  settings: SidekickSettings,
  threadId: string,
  itemId: string,
): Promise<boolean> {
  await registry.ensureLoaded();
  const thread = registry.getThread(threadId);
  if (!thread) throw bythewayError("thread-not-found", "线程不存在");
  const item = queued.takeById(threadId, itemId);
  if (!item) return false;
  try {
    await askThread(paseo, settings, {
      mainAgentId: thread.mainAgentId,
      question: item.question,
      attachments: item.attachments,
      echoImages: item.echoImages,
      mode: thread.mode,
      target: { kind: "continue", threadId },
      activeTurnBehavior: "interrupt",
      clientRequestId: `queue-promote:${item.id}`,
      locale: item.locale,
    });
    return true;
  } catch (error) {
    queued.requeueFront(threadId, item);
    console.error("[bytheway] queued promote failed", message(error));
    return false;
  }
}

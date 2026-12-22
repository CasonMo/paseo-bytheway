import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { promptCopy } from "./prompt-markers";
import type { ThreadMode, TimelineSyncCursor } from "../shared/types";
import { snapshotFeatureValues } from "../shared/controls";

export type PaseoApi = PluginHandlerContext["paseo"];
type AgentHandle = ReturnType<PaseoApi["agents"]["ref"]>;
type TimelinePage = Awaited<ReturnType<AgentHandle["timeline"]["refetch"]>>;
export type TimelineEntry = TimelinePage["entries"][number];
export type TimelineItem = TimelineEntry["item"];

/* ------------------------------------------------------------------ */
/* 转录线性化（消息 + 工具动作）                                          */
/* ------------------------------------------------------------------ */

export type ToolTier = "change" | "info" | "minor";

export interface TranscriptUnit {
  kind: "user" | "assistant" | "tool";
  /** 消息：原文（未截断）；工具：摘要行（已按分级截断）。 */
  text: string;
  tier?: ToolTier;
}

export interface TranscriptTail {
  units: TranscriptUnit[];
  endCursor: TimelineSyncCursor | null;
}

export interface TranscriptDelta {
  units: TranscriptUnit[];
  endCursor: TimelineSyncCursor | null;
  hasNewer: boolean;
  staleCursor: boolean;
  gap: boolean;
  reset: boolean;
}

const MAX_CHARS_PER_MESSAGE = 1500;
export const SNAPSHOT_BUDGET = 8000;
export const DIGEST_BUDGET = 2000;
export const PASSIVE_SNAPSHOT_MESSAGES = 12;
export const PASSIVE_SNAPSHOT_BUDGET = 12000;
export const INCREMENT_MESSAGES = 3;
export const INCREMENT_BUDGET = 3000;

function truncate(text: string, max: number): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max)}…`;
}

function diffStat(unifiedDiff: string | undefined): { stat: string; hunk: string } {
  if (!unifiedDiff) return { stat: "", hunk: "" };
  let plus = 0;
  let minus = 0;
  let hunk = "";
  for (const line of unifiedDiff.split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) plus += 1;
    else if (line.startsWith("-")) minus += 1;
    else if (!hunk && line.startsWith("@@")) hunk = line.slice(0, 80);
  }
  const stat = plus || minus ? ` +${plus}/-${minus}` : "";
  return { stat, hunk };
}

const CHANGE_SHELL_RE =
  /(^|\s|\||;|&&)(rm|mv|cp|mkdir|touch|chmod|chown|kill|pkill|git\s+(commit|push|merge|rebase|reset|checkout|switch|add)|npm\s+(install|i|publish|uninstall)|pnpm|yarn|cargo|go\s+(build|test|run)|make|docker|kubectl|curl|wget|ssh|scp|git\s+stash)/i;

function toolUnit(
  item: Extract<TimelineItem, { type: "tool_call" }>,
  locale?: string,
): TranscriptUnit {
  const copy = promptCopy(locale);
  const failed =
    item.status === "failed"
      ? copy.toolFailed
      : item.status === "canceled"
        ? copy.toolCanceled
        : "";
  const detail = item.detail;
  let line: string;
  let tier: ToolTier = "minor";

  switch (detail.type) {
    case "edit": {
      const { stat, hunk } = diffStat(detail.unifiedDiff);
      line = `- [edit] ${detail.filePath}${stat}${hunk ? ` ${hunk}` : ""}${failed}`;
      tier = "change";
      break;
    }
    case "write": {
      line = `- [write] ${detail.filePath}${failed}`;
      tier = "change";
      break;
    }
    case "shell": {
      const change = CHANGE_SHELL_RE.test(detail.command);
      line = `- [shell] ${detail.command}${failed}`;
      tier = change ? "change" : "info";
      break;
    }
    case "read": {
      line = `- [read] ${detail.filePath}${failed}`;
      tier = "info";
      break;
    }
    case "search": {
      line = `- [search] ${detail.query}${detail.content ? copy.toolHasResults : ""}${failed}`;
      tier = "info";
      break;
    }
    default: {
      line = `- [${item.name}]${failed}`;
      tier = "minor";
      break;
    }
  }

  const cap = tier === "change" ? 200 : tier === "info" ? 150 : 30;
  return { kind: "tool", text: truncate(line, cap), tier };
}

/** 读取主会话转录尾部并线性化为「消息 + 工具动作」序列。 */
export async function fetchTranscriptTail(
  paseo: PaseoApi,
  agentId: string,
  limit = 100,
  locale?: string,
): Promise<TranscriptTail> {
  const page = await paseo.agents.ref(agentId).timeline.refetch({ direction: "tail", limit });
  return {
    units: transcriptUnits(page.entries, locale),
    endCursor: page.endCursor ?? null,
  };
}

/** 读取主会话在指定游标之后的新增内容。 */
export async function fetchTranscriptAfter(
  paseo: PaseoApi,
  agentId: string,
  cursor: TimelineSyncCursor,
  limit = 100,
  locale?: string,
): Promise<TranscriptDelta> {
  const page = await paseo.agents.ref(agentId).timeline.refetch({
    direction: "after",
    cursor,
    limit,
  });
  return {
    units: transcriptUnits(page.entries, locale),
    endCursor: page.endCursor ?? null,
    hasNewer: page.hasNewer,
    staleCursor: page.staleCursor,
    gap: page.gap,
    reset: page.reset,
  };
}

function transcriptUnits(entries: TimelinePage["entries"], locale?: string): TranscriptUnit[] {
  const units: TranscriptUnit[] = [];
  for (const entry of entries) {
    const item = entry.item;
    if (item.type === "user_message") {
      units.push({ kind: "user", text: item.text });
    } else if (item.type === "assistant_message") {
      units.push({ kind: "assistant", text: item.text });
    } else if (item.type === "tool_call") {
      units.push(toolUnit(item, locale));
    }
  }
  return units;
}

/* ------------------------------------------------------------------ */
/* 文本构建                                                             */
/* ------------------------------------------------------------------ */

const TIER_PRIORITY: Record<ToolTier, number> = { change: 0, info: 1, minor: 2 };

export function buildDigestLines(
  units: TranscriptUnit[],
  budget = DIGEST_BUDGET,
): string[] {
  const tools = units.filter((unit) => unit.kind === "tool");
  // 最近的动作优先（同优先级内），再按分级排序，最后按预算装配
  const indexed = tools.map((unit, index) => ({ unit, index }));
  indexed.sort((a, b) => {
    const tierDelta = TIER_PRIORITY[a.unit.tier ?? "minor"] - TIER_PRIORITY[b.unit.tier ?? "minor"];
    if (tierDelta !== 0) return tierDelta;
    return b.index - a.index;
  });
  const kept: Array<{ text: string; index: number }> = [];
  let used = 0;
  for (const { unit, index } of indexed) {
    const cost = unit.text.length + 1;
    if (used + cost > budget) continue;
    used += cost;
    kept.push({ text: unit.text, index });
  }
  kept.sort((a, b) => a.index - b.index);
  return kept.map((entry) => entry.text);
}

export function buildSnapshotText(
  tail: TranscriptTail,
  options: {
    messages: number;
    includeDigest: boolean;
    budget?: number;
    passive?: boolean;
    locale?: string;
  },
): string {
  const copy = promptCopy(options.locale);
  const budget = options.budget ?? SNAPSHOT_BUDGET;
  const messageUnits = tail.units.filter((unit) => unit.kind !== "tool");
  const recent =
    options.messages <= 0 ? [] : messageUnits.slice(-Math.max(1, options.messages));
  const lines: string[] = [];
  let used = 0;
  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const unit = recent[i];
    const role = unit.kind === "user" ? copy.userRole : copy.assistantRole;
    const rendered = `${role}: ${truncate(unit.text, MAX_CHARS_PER_MESSAGE)}`;
    if (used + rendered.length > budget && lines.length > 0) break;
    used += rendered.length;
    lines.unshift(rendered);
  }

  const digestLines = options.includeDigest ? buildDigestLines(tail.units) : [];
  const parts: string[] = [
    copy.snapshotHeader(new Date().toISOString(), options.passive === true),
  ];
  if (lines.length > 0) parts.push(`${copy.recentMessagesHeading}\n${lines.join("\n\n")}`);
  if (digestLines.length > 0) parts.push(`${copy.recentActionsHeading}\n${digestLines.join("\n")}`);
  if (lines.length === 0 && digestLines.length === 0) parts.push(copy.snapshotEmpty);
  return parts.join("\n\n");
}

/** 被动同步模式：构建「主会话增量更新」。返回 null 表示没有新内容。 */
export function buildIncrementText(
  units: TranscriptUnit[],
  includeDigest: boolean,
  locale?: string,
): string | null {
  const copy = promptCopy(locale);
  const freshMessages = units.filter((unit) => unit.kind !== "tool").slice(-INCREMENT_MESSAGES);
  const digestLines = includeDigest ? buildDigestLines(units, 800) : [];
  if (freshMessages.length === 0 && digestLines.length === 0) return null;

  const lines: string[] = [];
  let used = 0;
  for (let i = freshMessages.length - 1; i >= 0; i -= 1) {
    const unit = freshMessages[i];
    const role = unit.kind === "user" ? copy.userRole : copy.assistantRole;
    const rendered = `${role}: ${truncate(unit.text, 1000)}`;
    if (used + rendered.length > INCREMENT_BUDGET && lines.length > 0) break;
    used += rendered.length;
    lines.unshift(rendered);
  }
  const parts = [copy.incrementHeader(new Date().toISOString())];
  if (lines.length > 0) parts.push(lines.join("\n\n"));
  if (digestLines.length > 0) parts.push(`${copy.newActionsHeading}\n${digestLines.join("\n")}`);
  return parts.join("\n\n");
}

/** 每轮都可见的主会话身份信息；即使快照关闭，也不让侧聊靠 cwd 猜“这个项目”。 */
export function buildSessionBrief(input: {
  mainAgentId: string;
  title: string | null;
  cwd: string | null;
  provider: string | null;
  model: string | null;
  tail?: TranscriptTail | null;
  locale?: string;
}): string {
  const copy = promptCopy(input.locale);
  const lines = [
    copy.briefHeader,
    `${copy.mainAgentLabel} ${input.mainAgentId}`,
  ];
  if (input.title) lines.push(`${copy.mainTitleLabel} ${truncate(input.title, 200)}`);
  if (input.cwd) lines.push(`${copy.workingDirectoryLabel} ${input.cwd}`);
  if (input.provider || input.model) {
    lines.push(`- Provider/Model: ${[input.provider, input.model].filter(Boolean).join("/")}`);
  }
  const lastUser = [...(input.tail?.units ?? [])]
    .reverse()
    .find((unit) => unit.kind === "user");
  if (lastUser) lines.push(`${copy.latestUserMessageLabel} ${truncate(lastUser.text, 600)}`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* 系统提示词                                                            */
/* ------------------------------------------------------------------ */

export interface SystemPromptOptions {
  mainAgentId: string;
  mode: ThreadMode | "provider";
  toolsAvailable: boolean;
  passive: boolean;
  locale?: string;
}

export function buildSystemPrompt(options: SystemPromptOptions): string {
  const { mainAgentId, mode, toolsAvailable, passive, locale } = options;
  const copy = promptCopy(locale);
  const contextLine = copy.systemContext(mainAgentId, toolsAvailable, passive);
  const modeLine =
    mode === "ask"
      ? copy.systemModeAsk
      : mode === "provider"
        ? copy.systemModeProvider
        : copy.systemModeWork;
  return [copy.systemIntro, contextLine, modeLine, copy.systemClosing].join("\n");
}

/* ------------------------------------------------------------------ */
/* 主会话 agent 配置继承                                                  */
/* ------------------------------------------------------------------ */

/** 提取主会话/agent 快照 features 的原始值；实现由 shared/controls 统一维护。 */
export function featuresToValues(
  features: ReadonlyArray<{ id: string; value?: boolean | string | null }> | null | undefined,
): Record<string, unknown> {
  return snapshotFeatureValues(features);
}

/* ------------------------------------------------------------------ */
/* 能力探测                                                              */
/* ------------------------------------------------------------------ */

let toolsCache: { value: boolean; at: number } | null = null;

/** 探测 Paseo 工具注入是否开启（60 秒缓存）。 */
export async function detectToolsAvailable(paseo: PaseoApi): Promise<boolean> {
  if (toolsCache && Date.now() - toolsCache.at < 60_000) return toolsCache.value;
  try {
    const { config } = await paseo.config.get();
    const injected = toolsInjectedFromConfig(config);
    toolsCache = { value: injected, at: Date.now() };
    return injected;
  } catch {
    return toolsCache?.value ?? true;
  }
}

/** Paseo exposes daemon config either at the root or under `daemon`, depending on the caller. */
export function toolsInjectedFromConfig(config: unknown): boolean {
  const root = config as
    | {
        daemon?: { mcp?: { injectIntoAgents?: boolean } };
        mcp?: { injectIntoAgents?: boolean };
      }
    | null
    | undefined;
  return (
    root?.daemon?.mcp?.injectIntoAgents === true ||
    root?.mcp?.injectIntoAgents === true
  );
}

import type { ChatDisplay } from "../../shared/settings";
import type { LiveItem, ToolItem } from "../live/types";

export interface ToolGroupItem {
  kind: "toolGroup";
  key: string;
  turnId: string | null;
  items: ToolItem[];
}

export interface TurnGroupItem {
  kind: "turnGroup";
  key: string;
  turnId: string | null;
  items: LiveItem[];
  reasoningCount: number;
  toolItems: ToolItem[];
}

export type TranscriptItem = LiveItem | ToolGroupItem | TurnGroupItem;

export interface ToolGroupCounts {
  total: number;
  editedFiles: number;
  commands: number;
  readFiles: number;
  searches: number;
  otherTools: number;
}

function isGroupableTool(item: ToolItem): boolean {
  const name = item.name.trim().toLowerCase();
  const type = String(item.detail?.type ?? "");
  return (
    type !== "plan" &&
    name !== "plan_approval" &&
    name !== "speak" &&
    name !== "agent_message"
  );
}

/**
 * collapseToolCalls 合并同一 turn 内连续的工具调用；
 * collapseTurns 把已完成轮次的工作折成一行，运行中的最后一轮保持展开。
 */
export function groupToolCalls(
  items: readonly LiveItem[],
  display: ChatDisplay,
  options: { activeTurnId?: string | null; keepLastTurnOpen?: boolean } = {},
): TranscriptItem[] {
  if (display === "full") return [...items];
  if (display === "collapseTurns") {
    return groupWholeTurns(
      items,
      options.keepLastTurnOpen === true,
      options.activeTurnId ?? null,
    );
  }

  const output: TranscriptItem[] = [];
  let run: ToolItem[] = [];

  const flush = () => {
    if (run.length === 1) output.push(run[0]!);
    else if (run.length > 1) {
      output.push({
        kind: "toolGroup",
        key: `group:${run[0]!.key}`,
        turnId: run[0]!.turnId,
        items: run,
      });
    }
    run = [];
  };

  for (const item of items) {
    if (item.kind !== "tool" || !isGroupableTool(item)) {
      flush();
      output.push(item);
      continue;
    }
    if (run.length > 0 && run[0]!.turnId !== item.turnId) flush();
    run.push(item);
  }
  flush();
  return output;
}

function isFoldable(item: LiveItem): boolean {
  return (
    item.kind === "assistant" ||
    item.kind === "reasoning" ||
    item.kind === "tool"
  );
}

function itemTurnId(item: LiveItem): string | null {
  return item.kind === "assistant" || item.kind === "reasoning" || item.kind === "tool" || item.kind === "todo"
    ? item.turnId
    : null;
}

function groupWholeTurns(
  items: readonly LiveItem[],
  keepLastTurnOpen: boolean,
  activeTurnId: string | null,
): TranscriptItem[] {
  const output: TranscriptItem[] = [];
  let host: LiveItem & { kind: "user" } | null = null;
  let segment: LiveItem[] = [];

  const flush = (isLast: boolean) => {
    if (segment.length === 0) return;
    const current = segment;
    segment = [];
    if (!host) {
      output.push(...current);
      return;
    }
    let replyIndex = -1;
    for (let index = current.length - 1; index >= 0; index -= 1) {
      if (current[index]?.kind === "assistant") {
        replyIndex = index;
        break;
      }
    }
    const reply = current[replyIndex];
    const segmentTurnId = current.reduce<string | null>(
      (value, item) => value ?? itemTurnId(item),
      null,
    );
    const activeSegment =
      keepLastTurnOpen &&
      isLast &&
      (activeTurnId ? segmentTurnId === activeTurnId : replyIndex < 0);
    if (activeSegment) {
      output.push(...current);
      return;
    }
    if (!reply || reply.kind !== "assistant" || replyIndex < 1) {
      output.push(...current);
      return;
    }
    const before = current.slice(0, replyIndex);
    const folded = before.filter(isFoldable);
    if (folded.length === 0) {
      output.push(...current);
      return;
    }
    const tools = folded.filter((item): item is ToolItem => item.kind === "tool");
    output.push({
      kind: "turnGroup",
      key: `turn:${host.key}`,
      turnId: reply.turnId ?? segmentTurnId,
      items: folded,
      reasoningCount: folded.filter((item) => item.kind === "reasoning").length,
      toolItems: tools,
    });
    output.push(...before.filter((item) => !isFoldable(item)));
    output.push(reply, ...current.slice(replyIndex + 1));
  };

  for (const item of items) {
    if (item.kind === "user") {
      flush(false);
      output.push(item);
      host = item;
      continue;
    }
    segment.push(item);
  }
  flush(true);
  return output;
}

export function summarizeToolGroup(items: readonly ToolItem[]): ToolGroupCounts {
  const editedFiles = new Set<string>();
  const readFiles = new Set<string>();
  let commands = 0;
  let searches = 0;
  let otherTools = 0;

  for (const item of items) {
    const detail = item.detail ?? {};
    const type = String(detail.type ?? "");
    if (type === "edit" || type === "write") {
      editedFiles.add(String(detail.filePath ?? item.callId));
    } else if (type === "shell") {
      commands += 1;
    } else if (type === "read") {
      readFiles.add(String(detail.filePath ?? item.callId));
    } else if (type === "search") {
      searches += 1;
    } else {
      otherTools += 1;
    }
  }

  return {
    total: items.length,
    editedFiles: editedFiles.size,
    commands,
    readFiles: readFiles.size,
    searches,
    otherTools,
  };
}

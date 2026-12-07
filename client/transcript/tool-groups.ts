import type { ChatDisplay } from "../../shared/settings";
import type { LiveItem, ToolItem } from "../live/types";

export interface ToolGroupItem {
  kind: "toolGroup";
  key: string;
  turnId: string | null;
  items: ToolItem[];
}

export type TranscriptItem = LiveItem | ToolGroupItem;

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
 * 非完整模式把同一 turn 内连续的工具调用合并成一行。
 * shortcut: collapseTurns 目前只折叠工具调用，需要整轮折叠时再扩展。
 */
export function groupToolCalls(items: readonly LiveItem[], display: ChatDisplay): TranscriptItem[] {
  if (display === "full") return [...items];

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

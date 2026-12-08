import { usePaseo } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";

export interface SidekickCounts {
  total: number;
  running: number;
  attention: number;
}

export interface TrackedSidekickAgent {
  workspaceId: string;
  running: boolean;
  attention: boolean;
}

interface AgentLike {
  id: string;
  workspaceId?: string | null;
  status?: string;
  requiresAttention?: boolean;
  archivedAt?: string | null;
  labels?: Record<string, string>;
}

type Paseo = ReturnType<typeof usePaseo>;

const agents = new Map<string, TrackedSidekickAgent>();
const listeners = new Set<() => void>();
let counts = new Map<string, SidekickCounts>();
let source: Paseo | null = null;
let unsubscribe: (() => void) | null = null;
let generation = 0;

export function summarizeTrackedSidekickAgents(
  entries: Iterable<TrackedSidekickAgent>,
): Map<string, SidekickCounts> {
  const summary = new Map<string, SidekickCounts>();
  for (const agent of entries) {
    const entry = summary.get(agent.workspaceId) ?? {
      total: 0,
      running: 0,
      attention: 0,
    };
    entry.total += 1;
    if (agent.running) entry.running += 1;
    if (agent.attention) entry.attention += 1;
    summary.set(agent.workspaceId, entry);
  }
  return summary;
}

function recompute(): void {
  counts = summarizeTrackedSidekickAgents(agents.values());
  for (const listener of listeners) listener();
}

function track(agent: AgentLike): boolean {
  if (agent.labels?.sidekick !== "1" || !agent.workspaceId || agent.archivedAt) {
    return agents.delete(agent.id);
  }
  const next: TrackedSidekickAgent = {
    workspaceId: agent.workspaceId,
    running: agent.status === "running",
    attention: Boolean(agent.requiresAttention),
  };
  const previous = agents.get(agent.id);
  if (
    previous &&
    previous.workspaceId === next.workspaceId &&
    previous.running === next.running &&
    previous.attention === next.attention
  ) {
    return false;
  }
  agents.set(agent.id, next);
  return true;
}

function stop(): void {
  generation += 1;
  unsubscribe?.();
  unsubscribe = null;
  source = null;
  agents.clear();
  counts = new Map();
}

function start(paseo: Paseo): void {
  if (source === paseo) return;
  stop();
  source = paseo;
  const current = generation;
  unsubscribe = paseo.agents.subscribe((update) => {
    const changed =
      update.kind === "remove" ? agents.delete(update.agentId) : track(update.agent);
    if (changed) recompute();
  });
  void paseo.agents
    .list({ filter: { labels: { sidekick: "1" }, includeArchived: false } })
    .then((listing) => {
      if (generation !== current || source !== paseo) return;
      let changed = false;
      for (const entry of listing.entries) changed = track(entry.agent) || changed;
      if (changed) recompute();
    })
    .catch(() => {});
}

export function useSidekickWorkspaceCounts(workspaceId: string): SidekickCounts | null {
  const paseo = usePaseo();
  const [, setRevision] = useState(0);
  useEffect(() => {
    start(paseo);
    const listener = () => setRevision((value) => value + 1);
    listeners.add(listener);
    listener();
    return () => {
      listeners.delete(listener);
    };
  }, [paseo]);
  return counts.get(workspaceId) ?? null;
}

export function disposeSidekickCounts(): void {
  stop();
  listeners.clear();
}

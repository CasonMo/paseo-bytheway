import type { AgentSnapshot, PaseoApi } from "./thread-metadata";

type AgentHandle = ReturnType<PaseoApi["agents"]["ref"]>;

export interface AgentLookup {
  agent: AgentSnapshot;
  fromTimeline: boolean;
}

// Paseo 0.22 can omit projectless agents from both the directory and refresh().
// A timeline page includes the current snapshot even for an empty conversation.
export async function timelineAgent(handle: AgentHandle): Promise<AgentSnapshot | null> {
  try {
    const { agent } = await handle.timeline.refetch({ direction: "tail", limit: 1 });
    return agent?.id === handle.id ? agent : null;
  } catch (error) {
    if (error instanceof Error && /^Agent not found\b/i.test(error.message)) return null;
    throw error;
  }
}

export async function readAgent(handle: AgentHandle): Promise<AgentLookup | null> {
  const result = await handle.refresh();
  if (result) return { agent: result.agent, fromTimeline: false };
  const agent = await timelineAgent(handle);
  return agent ? { agent, fromTimeline: true } : null;
}

type Workspace = Exclude<Parameters<PaseoApi["workspaces"]["ref"]>[0], string>;

export function workspaceAgents(
  paseo: PaseoApi,
  workspaceId: string,
  snapshot: AgentLookup | null,
) {
  const agent = snapshot?.agent;
  if (!snapshot?.fromTimeline || agent?.workspaceId !== workspaceId || !agent.cwd) {
    return paseo.workspaces.ref(workspaceId).agents;
  }
  // The SDK's create path uses only these two fields. Supplying both avoids a
  // second filtered workspace lookup and keeps placement explicit even if detached.
  const workspace: Pick<Workspace, "id" | "workspaceDirectory"> = {
    id: workspaceId,
    workspaceDirectory: agent.cwd,
  };
  return paseo.workspaces.ref(workspace as Workspace).agents;
}

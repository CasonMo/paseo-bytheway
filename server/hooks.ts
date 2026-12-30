import { readAgent } from "./agent-lookup";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import type { SidekickSettings } from "../shared/settings";
import { notificationContent, shouldNotifyPermission } from "../shared/notification-policy";
import type { ThreadRecord } from "../shared/types";
import { ensureLoaded, findThreadByAgentId } from "./registry";
import { promptCopy } from "./prompt-markers";

export type ServerContext = PluginServerContext & { readonly paseo?: PluginHandlerContext["paseo"] };

const timers = new Set<ReturnType<typeof setTimeout>>();

function permissionKind(request: { detail?: unknown; kind?: string }): "read" | "write" {
  const type = (request.detail as { type?: string } | undefined)?.type;
  return type === "read" || type === "search" ? "read" : "write";
}

async function threadForAgent(agentId: string): Promise<ThreadRecord | undefined> {
  await ensureLoaded();
  return findThreadByAgentId(agentId);
}

/**
 * 侧聊 agent 的权限策略与超时兜底（仅对本插件的线程生效）：
 * - follow（默认）：不接管，完全交给 Paseo 原生处理（与主会话一致）
 * - ask：等待用户在面板处理；超时后自动拒绝（只读/写分别计时）
 * - allow-readonly：只读类请求自动放行，写类走超时
 * - deny-all：立即拒绝
 */
export function registerPermissionAutoHandlers(
  server: ServerContext,
  readSettings: () => Promise<SidekickSettings>,
): () => void {
  const dispose = server.addHook("agent.permission.before", async (event, { paseo }) => {
    try {
      const agentId = event.agent.id;
      const thread = await threadForAgent(agentId);
      if (!thread) return; // 只处理本插件的侧聊 agent

      const settings = await readSettings();
      if (settings.permissionPolicy === "follow") return;

      const kind = permissionKind(event.request);
      const ref = paseo.agents.ref(agentId);
      const copy = promptCopy(thread.locale);

      if (settings.permissionPolicy === "deny-all") {
        await ref
          .respondToPermission({
            requestId: event.request.id,
            response: { behavior: "deny", message: copy.permissionDeniedAll },
          })
          .catch(() => {});
        return;
      }

      if (settings.permissionPolicy === "allow-readonly" && kind === "read") {
        await ref.respondToPermission({ requestId: event.request.id, response: { behavior: "allow" } }).catch(() => {});
        return;
      }

      const minutes = kind === "read" ? settings.permissionTimeoutReadMin : settings.permissionTimeoutWriteMin;
      if (minutes <= 0) return;
      const timeoutRef = server.paseo?.agents.ref(agentId) ?? ref;
      const timer = setTimeout(() => {
        timers.delete(timer);
        void (async () => {
          try {
            const snapshot = await readAgent(timeoutRef);
            const pending = snapshot?.agent.pendingPermissions ?? [];
            if (!pending.some((entry) => entry.id === event.request.id)) return; // 已被处理
            await timeoutRef.respondToPermission({
              requestId: event.request.id,
              response: { behavior: "deny", message: copy.permissionTimeout },
            });
          } catch {
            // 会话可能已结束
          }
        })();
      }, minutes * 60_000);
      timers.add(timer);
    } catch (error) {
      console.error("[bytheway] permission auto-handler failed", error);
    }
  });

  return () => {
    dispose();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };
}

/** 侧聊完成/失败/等待权限时发送系统通知；点击后由客户端打开对应面板线程。 */
export function registerNotificationHooks(
  server: PluginServerContext,
  readSettings: () => Promise<SidekickSettings>,
): () => void {
  const disposeTurn = server.addHook("agent.turn.after", async (event, { paseo }) => {
    try {
      if (event.outcome.kind === "canceled") return;
      const settings = await readSettings();
      if (!settings.notifyOnFinish) return;
      const thread = await threadForAgent(event.agent.id);
      if (!thread || thread.state !== "open") return;
      const queued = await paseo.agents
        .ref(event.agent.id)
        .queue.list()
        .catch(() => null);
      if (queued && queued.items.length > 0) return;
      const failed = event.outcome.kind === "failed";
      const content = notificationContent(failed ? "failed" : "finished", thread.title);
      await server.notifications
        .send({
          ...content,
          key: `bytheway:turn:${thread.id}:${event.turnId ?? Date.now()}`,
          open: { type: "agent", agentId: thread.agentId },
          data: {
            workspaceId: thread.workspaceId,
            mainAgentId: thread.mainAgentId,
            threadId: thread.id,
            agentId: thread.agentId,
          },
        })
        .catch((error) => console.error("[bytheway] finish notification failed", error));
    } catch (error) {
      console.error("[bytheway] finish notification hook failed", error);
    }
  });

  const disposePermission = server.addHook("agent.permission.before", async (event) => {
    try {
      const settings = await readSettings();
      const thread = await threadForAgent(event.agent.id);
      if (!thread || thread.state !== "open") return;
      const kind = permissionKind(event.request);
      if (!shouldNotifyPermission(settings, kind)) return;
      const content = notificationContent("permission", thread.title);
      await server.notifications
        .send({
          ...content,
          key: `bytheway:permission:${thread.id}:${event.request.id}`,
          open: { type: "agent", agentId: thread.agentId },
          data: {
            workspaceId: thread.workspaceId,
            mainAgentId: thread.mainAgentId,
            threadId: thread.id,
            agentId: thread.agentId,
          },
        })
        .catch((error) => console.error("[bytheway] permission notification failed", error));
    } catch (error) {
      console.error("[bytheway] permission notification hook failed", error);
    }
  });

  return () => {
    disposeTurn();
    disposePermission();
  };
}

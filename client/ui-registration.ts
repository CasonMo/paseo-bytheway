import type { PluginClientContext } from "@getpaseo/plugin/client";
import { threadsAsk } from "../shared/contracts";
import { SidekickWorkspaceBadge } from "./entrypoints";
import { localizeServerMessage, messages } from "./i18n";
import { messageOf } from "./errors";
import { requestNewThread, requestThreadFocus } from "./panel-focus";
import { SidekickPanel } from "./panel";
import { newRequestId } from "./request-id";
import { disposeSidekickCounts } from "./sidekick-counts";
import { SidekickSettingsScreen } from "./settings-screen";
import { IMAGE_ECHO_KIND } from "../shared/timeline-kinds";
import { imageEchoSchema, ImageEchoItem } from "./image-echo";
import { registerImagePreview } from "./image-preview";

let client: PluginClientContext | null = null;

/** 注册全部客户端贡献（面板 / 命令中心 / 斜杠命令 / 设置页）。文案由宿主按 App 语言解析。 */
export function registerSidekickUi(context: PluginClientContext): () => void {
  client = context;

  const cleanups: Array<() => void> = [];
  const pills = new Map<string, { remove(): void }>();

  const removePill = (agentId: string) => {
    pills.get(agentId)?.remove();
    pills.delete(agentId);
  };

  const ensurePill = (agent: {
    id: string;
    workspaceId?: string;
    labels?: Record<string, string>;
    background?: boolean;
    archivedAt?: string | null;
  }) => {
    if (!agent.workspaceId || agent.background || agent.archivedAt || agent.labels?.sidekick) {
      removePill(agent.id);
      return;
    }
    if (pills.has(agent.id)) return;
    try {
      const registration = context.addComposerPill({
        id: "bytheway",
        workspaceId: agent.workspaceId,
        agentId: agent.id,
        button: {
          title: messages.message("panelTitle"),
          icon: "MessagesSquare",
          label: messages.message("sideChatComposerAction"),
          behavior: {
            kind: "action",
            onPress() {
              context.openPanel("bytheway", {
                location: "explorer",
                workspaceId: agent.workspaceId!,
                agentId: agent.id,
              });
            },
          },
        },
      });
      pills.set(agent.id, registration);
    } catch {
      // 某些宿主导入的 agent 可能还没有可挂载的 composer
    }
  };

  void context.paseo.agents
    .list({})
    .then((listing) => listing.entries.forEach((entry) => ensurePill(entry.agent)))
    .catch(() => {});

  const unsubscribePills = context.paseo.agents.subscribe((update) => {
    if (update.kind === "remove") {
      removePill(update.agentId);
      return;
    }
    ensurePill(update.agent);
  });
  cleanups.push(unsubscribePills);

  cleanups.push(
    context.addAgentPanel({
      id: "bytheway",
      title: messages.message("panelTitle"),
      icon: "MessagesSquare",
      locations: ["explorer", "workspace"],
      Component: SidekickPanel,
    }),
  );

  cleanups.push(
    context.addTimelineRenderer({
      kind: IMAGE_ECHO_KIND,
      version: 1,
      schema: imageEchoSchema,
      Component: ImageEchoItem,
    }),
  );

  cleanups.push(registerImagePreview(context));

  cleanups.push(
    context.onNotificationOpen(({ event, navigation }) => {
      const data = event.data ?? {};
      const workspaceId = typeof data.workspaceId === "string" ? data.workspaceId : null;
      const mainAgentId = typeof data.mainAgentId === "string" ? data.mainAgentId : null;
      const threadId = typeof data.threadId === "string" ? data.threadId : null;
      const agentId = typeof data.agentId === "string" ? data.agentId : null;
      if (!workspaceId || !mainAgentId) return;
      if (threadId) requestThreadFocus({ mainAgentId, threadId });
      try {
        context.workspaceLayout(workspaceId).open(
          { panelId: "bytheway", params: { agentId: mainAgentId } },
          { placement: { type: "explorer" } },
        );
      } catch {
        try {
          context.openPanel("bytheway", { location: "explorer", workspaceId, agentId: mainAgentId });
        } catch {
          if (agentId) navigation.openAgent({ agentId });
        }
      }
      try {
        navigation.openWorkspace({ workspaceId });
      } catch {
        // 同上：客户端无法定位 workspace 时不阻塞通知处理。
      }
    }),
  );

  cleanups.push(
    context.addCommandCenterItem({
      id: "bytheway-open",
      title: messages.message("reg.cmdOpenPanel"),
      icon: "MessagesSquare",
      keywords: ["sidekick", "btw", "side", "侧聊", "旁路", "サイドチャット", "사이드 채팅"],
      context: "agent",
      onSelect({ openPanel }) {
        openPanel("bytheway", { location: "explorer" });
      },
    }),
  );

  cleanups.push(
    context.addWorkspaceRowBadgeItem({
      id: "bytheway",
      title: messages.message("panelTitle"),
      icon: "MessagesSquare",
      Component: SidekickWorkspaceBadge,
    }),
  );

  cleanups.push(
    context.addCommandCenterItem({
      id: "bytheway-open-settings",
      title: messages.message("reg.cmdSettings"),
      icon: "Settings2",
      keywords: ["sidekick", "侧聊", "设置", "設定", "설정"],
      context: "global",
      onSelect({ openSettings }) {
        openSettings("bytheway-settings");
      },
    }),
  );

  cleanups.push(
    context.addSettingsScreen({
      id: "bytheway-settings",
      title: messages.message("panelTitle"),
      icon: "Settings2",
      Component: SidekickSettingsScreen,
    }),
  );

  const askCommand = (
    name: string,
    description: ReturnType<typeof messages.message>,
    kind: "continue" | "new",
  ) => {
    cleanups.push(
      context.addSlashCommand({
        name,
        description,
        argumentHint: messages.message("reg.argQuestion"),
        context: "agent",
        async onSubmit({ args, agent, rpc, openPanel }) {
          const question = args.trim();
          if (!question) {
            openPanel("bytheway", { location: "explorer" });
            if (kind === "new") requestNewThread(agent.id);
            return;
          }
          try {
            const result = await rpc(threadsAsk, {
              mainAgentId: agent.id,
              question,
              mode: "ask",
              target: kind === "new" ? { kind: "new" } : { kind: "continue" },
              clientRequestId: newRequestId(),
            });
            requestThreadFocus({ mainAgentId: agent.id, threadId: result.threadId });
          } catch (error) {
            throw new Error(localizeServerMessage(messageOf(error), context.i18n.locale));
          } finally {
            openPanel("bytheway", { location: "explorer" });
          }
        },
      }),
    );
  };

  askCommand("btw", messages.message("reg.slashBtw"), "continue");
  askCommand("btw-new", messages.message("reg.slashBtwNew"), "new");

  cleanups.push(
    context.addSlashCommand({
      name: "fork",
      description: messages.message("reg.slashFork"),
      argumentHint: messages.message("reg.argFork"),
      context: "agent",
      async onSubmit({ args, agent, paseo }) {
        const page = await paseo.agents.ref(agent.id).timeline.refetch({
          direction: "tail",
          limit: 200,
          projection: "canonical",
        });
        const title = agent.title ?? agent.id;
        const { i18n } = context;
        const lines = [i18n.t(messages, "reg.forkIntro", { title })];
        const user = i18n.t(messages, "reg.forkUser");
        const assistant = i18n.t(messages, "reg.forkAssistant");
        for (const entry of page.entries) {
          const item = entry.item;
          if (item.type === "user_message") lines.push(user + ": " + item.text);
          else if (item.type === "assistant_message") lines.push(assistant + ": " + item.text);
        }
        await paseo.workspaces.ref(agent.workspaceId).agents.create({
          config: {
            provider: agent.model ? `${agent.provider}/${agent.model}` : agent.provider,
          },
          title: i18n.t(messages, "reg.forkTitle", { title }),
          prompt: args.trim() || undefined,
          attachments: [
            {
              type: "text",
              mimeType: "text/plain",
              title: i18n.t(messages, "reg.forkTranscript", { title }),
              text: lines.join("\n\n"),
            },
          ],
        });
      },
    }),
  );

  return () => {
    for (const dispose of cleanups) dispose();
    for (const agentId of [...pills.keys()]) removePill(agentId);
    disposeSidekickCounts();
    client = null;
  };
}

/** 从面板打开本插件的设置页（client.openSettings）。返回是否成功。 */
export function openSidekickSettings(): boolean {
  try {
    if (!client) return false;
    client.openSettings("bytheway-settings");
    return true;
  } catch {
    return false;
  }
}

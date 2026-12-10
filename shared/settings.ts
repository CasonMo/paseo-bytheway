import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const CHAT_DISPLAYS = ["full", "collapseToolCalls", "collapseTurns"] as const;
export type ChatDisplay = (typeof CHAT_DISPLAYS)[number];

/** 会话由谁渲染：插件自绘（默认）或宿主时间线（支持 Gen-UI 等宿主渲染器）。 */
export const TRANSCRIPT_RENDERERS = ["builtin", "host"] as const;
export type TranscriptRenderer = (typeof TRANSCRIPT_RENDERERS)[number];

/** 每种会话渲染方式的共享元数据；新增枚举值时必须同步补全。 */
export const TRANSCRIPT_RENDERER_META = {
  builtin: { host: false, labelKey: "set.transcriptBuiltin" },
  host: { host: true, labelKey: "set.transcriptHost" },
} as const satisfies Record<TranscriptRenderer, { readonly host: boolean; readonly labelKey: string }>;

/** 内置快捷预设：每行「标题::提示词」。 */
export const sidekickSettings = defineSettings({
  id: "bytheway-settings",
  scope: "host",
  version: 7,
  schema: z.object({
    // 新线程默认模型；Mode/Thinking/Features 跟随主会话或 provider 默认。
    defaultModel: z.string().default("follow"),
    // 按 provider/model 记住用户实际使用过的 Mode、思考档与 Features。
    rememberModelConfig: z.boolean().default(true),

    // 镜像 Paseo「聊天显示」；非 full 时折叠连续工具调用。
    chatDisplay: z.enum(CHAT_DISPLAYS).default("collapseTurns"),

    // 会话渲染：builtin 用插件自己的 transcript；host 用宿主 <AgentChat>，Gen-UI / 工具卡片 / 审批跟宿主一致。
    transcriptRenderer: z.enum(TRANSCRIPT_RENDERERS).default("builtin"),

    // 上下文
    snapshotDepth: z.number().int().min(0).max(50).default(6),
    includeActionDigest: z.boolean().default(true),
    contextFallback: z.enum(["auto", "off"]).default("auto"),

    // 线程行为
    attachToMain: z.boolean().default(true),
    aiTitles: z.boolean().default(true),
    titleModel: z.string().default("follow"),
    busySendBehavior: z.enum(["queue", "interrupt"]).default("queue"),
    notifyOnFinish: z.boolean().default(true),
    notifyOnPermission: z.boolean().default(true),

    // 权限
    permissionPolicy: z.enum(["follow", "ask", "allow-readonly", "deny-all"]).default("follow"),
    permissionTimeoutReadMin: z.number().int().min(0).max(1440).default(15),
    permissionTimeoutWriteMin: z.number().int().min(0).max(1440).default(30),

    // 并发与停止
    maxConcurrentTotal: z.number().int().min(1).max(16).default(8),
    experimentalCancel: z.boolean().default(true),
  }),
  migrate: (values, fromVersion) => {
    if (values && typeof values === "object") {
      let next = values as Record<string, unknown>;
      if (fromVersion < 2 && next.permissionPolicy === "ask") {
        next = { ...next, permissionPolicy: "follow" };
      }
      if (fromVersion < 3) {
        const { defaultMode: _defaultMode, maxConcurrentAsk: _ask, maxConcurrentWork: _work, ...rest } = next;
        next = rest;
      }
      if (fromVersion < 4 && next.rememberModelConfig === undefined) {
        next = { ...next, rememberModelConfig: true };
      }
      if (fromVersion < 5 && next.chatDisplay === undefined) {
        next = { ...next, chatDisplay: "collapseTurns" };
      }
      if (fromVersion < 7 && next.transcriptRenderer === undefined) {
        next = { ...next, transcriptRenderer: "builtin" };
      }
      if (fromVersion < 6) {
        if (next.busySendBehavior === undefined) {
          next = { ...next, busySendBehavior: "queue" };
        }
        if (next.notifyOnFinish === undefined) {
          next = { ...next, notifyOnFinish: true };
        }
        if (next.notifyOnPermission === undefined) {
          next = { ...next, notifyOnPermission: true };
        }
      }
      return next;
    }
    return values;
  },
});

export type SidekickSettings = z.infer<typeof sidekickSettings.schema>;

import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import {
  MAX_ATTACHMENT_BASE64_CHARS,
  MAX_ATTACHMENT_COUNT,
  MAX_TOTAL_BASE64_CHARS,
} from "./attachments";
import { imageEchoSchema } from "./image-echo";

/* ------------------------------------------------------------------ */
/* 公共 schema                                                          */
/* ------------------------------------------------------------------ */

export const threadModeSchema = z.enum(["ask", "work"]);
export type ThreadMode = z.infer<typeof threadModeSchema>;

/** Client App locale used to select agent-facing prompt language. */
const promptLocaleSchema = z.string().trim().max(35).optional();

export const featureValuesSchema = z.record(z.string(), z.unknown());
export type FeatureValues = z.infer<typeof featureValuesSchema>;

/** 外部输入的功能项：只接受标量，并限制 key 数与字符串长度。 */
export const featureValuesInputSchema = z
  .record(z.string().min(1).max(100), z.union([z.boolean(), z.string().max(2000)]))
  .refine((values) => Object.keys(values).length <= 50, {
    message: "too many feature values",
  });

export const threadStateSchema = z.enum(["open", "stopped", "dead"]);
export type ThreadState = z.infer<typeof threadStateSchema>;

/** 线程背后 agent 的运行时状态（用于状态圆点）。 */
export const threadRuntimeStatusSchema = z.enum([
  "initializing",
  "idle",
  "running",
  "error",
  "closed",
]);
export type ThreadRuntimeStatus = z.infer<typeof threadRuntimeStatusSchema>;

export const threadViewSchema = z.object({
  id: z.string(),
  mainAgentId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  title: z.string(),
  mode: threadModeSchema,
  fromProfile: z.boolean().optional(),
  provider: z.string(),
  model: z.string(),
  modeId: z.string().nullable(),
  thinkingOptionId: z.string().nullable(),
  featureValues: featureValuesSchema,
  state: threadStateSchema,
  stateReason: z.string().nullable(),
  pinned: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type ThreadView = z.infer<typeof threadViewSchema>;

export const rememberedModelConfigSchema = z.object({
  modeId: z.string().nullable(),
  thinkingOptionId: z.string().nullable(),
  featureValues: z.record(z.string(), z.union([z.boolean(), z.string()])),
  updatedAt: z.number().int().nonnegative(),
});
export type RememberedModelConfigView = z.infer<typeof rememberedModelConfigSchema>;

/** 用户随提问上传的图片/文件（base64 传输；图片走 images 通道，文件落盘后路径引用）。 */
export const userAttachmentSchema = z
  .object({
    kind: z.enum(["image", "file"]),
    fileName: z.string().min(1).max(255),
    mimeType: z.string().min(1).max(200),
    data: z.string().min(1).max(MAX_ATTACHMENT_BASE64_CHARS),
  })
  .refine((item) => item.kind !== "image" || item.mimeType.startsWith("image/"), {
    message: "image attachment must have an image/* mimeType",
  });
export const userAttachmentsSchema = z
  .array(userAttachmentSchema)
  .max(MAX_ATTACHMENT_COUNT)
  .refine(
    (list) => list.reduce((sum, item) => sum + item.data.length, 0) <= MAX_TOTAL_BASE64_CHARS,
    { message: "attachments exceed the total size limit" },
  );

/* ------------------------------------------------------------------ */
/* RPC 目录                                                             */
/* ------------------------------------------------------------------ */

export const threadsList = defineRpc({
  name: "bytheway.threads.list",
  input: z.object({ mainAgentId: z.string().min(1), locale: promptLocaleSchema }),
  output: z.object({
    threads: z.array(threadViewSchema),
    threadStatuses: z.record(z.string(), threadRuntimeStatusSchema),
  }),
});

export const modelConfigsList = defineRpc({
  name: "bytheway.model-configs.list",
  input: z.object({}),
  output: z.object({
    configs: z.record(z.string(), rememberedModelConfigSchema),
  }),
});

const profileIdSchema = z.string().trim().min(1).max(200);
export const profileViewSchema = z.object({
  id: profileIdSchema,
  name: z.string().min(1).max(200),
  provider: z.string().min(1).max(100).regex(/^[^/\s]+$/),
  model: z.string().max(200),
  modeId: z.string().max(200).nullable(),
  thinkingOptionId: z.string().max(200).nullable(),
  revision: z.string().length(64),
});
export type ProfileView = z.infer<typeof profileViewSchema>;
export const profilesList = defineRpc({
  name: "bytheway.profiles.list",
  input: z.object({}),
  output: z.object({ profiles: z.array(profileViewSchema) }),
});

const featureBase = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
});

export const profileFeatures = defineRpc({
  name: "bytheway.profiles.features",
  input: z.object({
    id: profileIdSchema,
    revision: z.string().length(64),
    model: z.string().min(1).max(200),
    mainAgentId: z.string().min(1).max(200),
    modeId: z.string().max(200).nullable(),
    thinkingOptionId: z.string().max(200).nullable(),
  }),
  output: z.object({
    features: z.array(z.discriminatedUnion("type", [
      featureBase.extend({ type: z.literal("toggle"), value: z.boolean() }),
      featureBase.extend({
        type: z.literal("select"),
        value: z.string().nullable(),
        options: z.array(featureBase),
      }),
    ])),
  }),
});

export const threadsAsk = defineRpc({
  name: "bytheway.threads.ask",
  input: z
    .object({
      mainAgentId: z.string().min(1),
      question: z.string().trim().max(8000),
      attachments: userAttachmentsSchema.optional(),
      /** 客户端生成的图片缩略图回显；服务端缺失时用原图兜底。 */
      echoImages: imageEchoSchema.optional(),
      mode: threadModeSchema.default("ask"),
      target: z
        .union([
          z.object({ kind: z.literal("continue"), threadId: z.string().min(1).optional() }),
          z.object({ kind: z.literal("new") }),
        ])
        .default({ kind: "continue" }),
      // Omitted uses the host default. Null explicitly follows the main session.
      profileId: profileIdSchema.nullable().optional(),
      profileRevision: z.string().length(64).optional(),
      model: z.string().min(1).max(200).optional(),
      modeId: z.string().min(1).max(200).nullable().optional(),
      thinkingOptionId: z.string().min(1).max(200).nullable().optional(),
      featureValues: featureValuesInputSchema.optional(),
      /** 显式覆盖运行中发送行为；面板键盘 Enter/Shift+Enter 用。 */
      activeTurnBehavior: z.enum(["queue", "interrupt"]).optional(),
      /** 换模型/模式新开线程时：接续的旧线程 agent id（新线程会读取其上下文）。 */
      continuationOf: z.string().min(1).optional(),
      clientRequestId: z.string().min(1).max(200).optional(),
      locale: promptLocaleSchema,
    })
    .refine((input) => input.question.length > 0 || (input.attachments?.length ?? 0) > 0, {
      message: "question or attachments required",
    }),
  output: z.object({
    threadId: z.string(),
    agentId: z.string(),
    created: z.boolean(),
    /** 实际生效的发送方式：send=普通发送，queue=排队，interrupt=打断了运行中的回答。 */
    behavior: z.enum(["send", "queue", "interrupt"]),
  }),
});

export const threadsArchive = defineRpc({
  name: "bytheway.threads.archive",
  input: z.object({ threadId: z.string().min(1) }),
  output: z.object({ ok: z.boolean() }),
});

export const threadsRename = defineRpc({
  name: "bytheway.threads.rename",
  input: z.object({ threadId: z.string().min(1), title: z.string().trim().min(1).max(120) }),
  output: z.object({ ok: z.boolean() }),
});

export const threadsPin = defineRpc({
  name: "bytheway.threads.pin",
  input: z.object({ threadId: z.string().min(1), pinned: z.boolean() }),
  output: z.object({ ok: z.boolean() }),
});

export const threadsRebuild = defineRpc({
  name: "bytheway.threads.rebuild",
  input: z.object({
    threadId: z.string().min(1),
    question: z.string().trim().max(8000).optional(),
    attachments: userAttachmentsSchema.optional(),
    echoImages: imageEchoSchema.optional(),
    model: z.string().min(1).max(200).optional(),
    modeId: z.string().min(1).max(200).nullable().optional(),
    thinkingOptionId: z.string().min(1).max(200).nullable().optional(),
    featureValues: featureValuesInputSchema.optional(),
    clientRequestId: z.string().min(1).max(200).optional(),
    locale: promptLocaleSchema,
  }),
  output: z.object({ threadId: z.string(), agentId: z.string() }),
});

export const threadsCancel = defineRpc({
  name: "bytheway.threads.cancel",
  input: z.object({ threadId: z.string().min(1), locale: promptLocaleSchema }),
  output: z.object({
    requested: z.boolean(),
    note: z.string(),
  }),
});

export const queuedSendViewSchema = z.object({
  id: z.string(),
  text: z.string(),
  attachmentCount: z.number().int().nonnegative(),
  createdAt: z.number(),
});

export const threadsQueue = defineRpc({
  name: "bytheway.threads.queue",
  input: z
    .object({
      threadId: z.string().min(1),
      question: z.string().trim().max(8000),
      attachments: userAttachmentsSchema.optional(),
      echoImages: imageEchoSchema.optional(),
      locale: promptLocaleSchema,
    })
    .refine((input) => input.question.length > 0 || (input.attachments?.length ?? 0) > 0, {
      message: "question or attachments required",
    }),
  output: z.object({ id: z.string(), position: z.number().int().positive() }),
});

export const threadsQueueList = defineRpc({
  name: "bytheway.threads.queue.list",
  input: z.object({ threadId: z.string().min(1) }),
  output: z.object({ items: z.array(queuedSendViewSchema) }),
});

export const threadsQueueRemove = defineRpc({
  name: "bytheway.threads.queue.remove",
  input: z.object({ threadId: z.string().min(1), itemId: z.string().min(1) }),
  output: z.object({ ok: z.boolean() }),
});

export const threadsQueuePromote = defineRpc({
  name: "bytheway.threads.queue.promote",
  input: z.object({ threadId: z.string().min(1), itemId: z.string().min(1) }),
  output: z.object({ ok: z.boolean() }),
});

/** 检查 GitHub main 上是否比当前安装版本更新（仅展示横幅，不做一键升级）。 */
export const updateCheck = defineRpc({
  name: "bytheway.update.check",
  input: z.object({}),
  output: z.object({
    updateAvailable: z.boolean(),
    current: z.string(),
    latest: z.string().nullable(),
    requiredPaseo: z.string().nullable(),
  }),
});


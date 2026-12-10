import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useAgent, useComposers, usePaseo, useRpc, useSettings } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Image, Platform, Pressable, Text, View } from "react-native";
import {
  threadsArchive,
  threadsAsk,
  threadsCancel,
  threadsList,
  threadsRebuild,
  threadsRename,
  updateCheck,
  modelConfigsList,
  type RememberedModelConfigView,
  type ThreadRuntimeStatus,
  type ThreadView,
} from "../shared/contracts";
import { PLUGIN_VERSION } from "../shared/meta";
import { modelConfigKey, resolveRememberedModelConfig } from "../shared/model-configs";
import { sidekickSettings, TRANSCRIPT_RENDERER_META } from "../shared/settings";
import {
  resolveThinkingRequest,
  thinkingChoiceForModelTarget,
  type ThinkingChoice,
} from "../shared/thinking";
import {
  agentFeatureValues,
  defaultProviderModeId,
  mergeFeatureDefaults,
  sanitizeFeatureValues,
  sameFeatureValues,
  threadModeForProviderMode,
  type ProviderFeatureLike,
  type ProviderModeLike,
} from "../shared/controls";
import {
  AgentChat,
  copyText,
  FlatList,
  Icon,
  openExternalUrl,
  ProviderIcon,
  ScrollView,
  TextInput,
  useToast,
} from "./host-ui";
import { TooltipIconButton } from "./tooltip-icon-button";
import {
  AttachmentError,
  attachmentsSupported,
  checkAttachmentLimits,
  clipboardFiles,
  fileToUserAttachment,
  pickFilesFromDialog,
  type AttachmentErrorCode,
} from "./attachments";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_COUNT,
  MAX_TOTAL_ATTACHMENT_BYTES,
  type UserAttachment,
} from "../shared/attachments";
import { OverlaySheet } from "./overlay";
import { onImagePreviewRequest, type ImagePreviewRequest } from "./image-preview";
import { localizeServerMessage, useLocale, useT } from "./i18n";
import {
  onNewThreadRequest,
  onThreadFocusRequest,
  peekPendingThreadFocus,
  takePendingNewThread,
  takePendingThreadFocus,
} from "./panel-focus";
import { bottomOffset, nextScrollFollow } from "./scroll-follow";
import { useKeyboardInset } from "./use-keyboard-inset";
import { openSidekickSettings } from "./ui-registration";
import { useThreadStream } from "./live/store";
import { SubagentPill } from "./subagents/SubagentPill";
import type { SubagentRow } from "./subagents/model";
import { useSidekickSubagents } from "./subagents/use-subagents";
import { AssistantMessageFooter, LiveItemView, PermissionBanner, TurnStatusLine } from "./transcript/items";
import { groupToolCalls } from "./transcript/tool-groups";

/** 反馈入口：GitHub 新建 issue（提问题 / 提功能）。 */
const FEEDBACK_URL = "https://github.com/CasonMo/paseo-bytheway/issues/new";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function newRequestId(): string {
  return `skreq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Tab / 列表里展示时去掉标题前缀。 */
function stripThreadPrefix(title: string): string {
  return title.replace(/^\[侧聊(·Build)?\]\s*/, "");
}

interface ThinkingOption {
  id: string;
  label: string;
  description?: string;
  isDefault?: boolean;
}

interface ModelOption {
  id: string;
  label: string;
  thinkingOptions?: ThinkingOption[];
  defaultThinkingOptionId?: string;
}

interface BackgroundWorkItem {
  id: string;
  kind: string;
  description: string | null;
  command?: string;
  startedAt: string;
  canStop?: boolean;
  stopToken?: string;
}

interface PendingAttachment extends UserAttachment {
  id: string;
  size: number;
  previewUrl: string | null;
}

const NO_THINKING_OPTIONS: ThinkingOption[] = [];

export function SidekickPanel({ theme, layout, host, agentId, navigation }: PluginAgentPanelProps) {
  const paseo = usePaseo();
  const toast = useToast();
  const compact = layout.compact;
  /** 宿主 <AgentChat>（Paseo 0.20.x+）：有它且设置选了 AgentChat 模式时，会话和输入框都交给宿主。 */
  const HostAgentChat = typeof AgentChat === "function" ? AgentChat : null;
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const keyboardInset = useKeyboardInset(rootRef);

  const listRpc = useRpc(threadsList);
  const askRpc = useRpc(threadsAsk);
  const archiveRpc = useRpc(threadsArchive);
  const cancelRpc = useRpc(threadsCancel);
  const rebuildRpc = useRpc(threadsRebuild);
  const renameRpc = useRpc(threadsRename);
  const updateRpc = useRpc(updateCheck);
  const modelConfigsRpc = useRpc(modelConfigsList);

  const settingsState = useSettings(sidekickSettings);
  const experimentalCancel = settingsState.status === "ready" ? settingsState.values.experimentalCancel : true;
  const chatDisplay =
    settingsState.status === "ready" ? settingsState.values.chatDisplay : "collapseTurns";
  const transcriptRenderer =
    settingsState.status === "ready" ? settingsState.values.transcriptRenderer : "builtin";
  const isAgentChatMode =
    HostAgentChat !== null &&
    TRANSCRIPT_RENDERER_META[transcriptRenderer].host;
  const rememberModelConfig =
    settingsState.status === "ready" ? settingsState.values.rememberModelConfig : true;
  const locale = useLocale();
  const t = useT();
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{ latest: string; requiredPaseo: string | null } | null>(null);
  const [rememberedModelConfigs, setRememberedModelConfigs] = useState<
    Record<string, RememberedModelConfigView>
  >({});

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await updateRpc({});
        if (cancelled) return;
        if (result.updateAvailable && result.latest) {
          setUpdateInfo({ latest: result.latest, requiredPaseo: result.requiredPaseo });
        }
      } catch {
        // 检查失败不打扰
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [updateRpc]);

  const loadModelConfigs = useCallback(async () => {
    if (!rememberModelConfig) {
      setRememberedModelConfigs({});
      return;
    }
    try {
      const result = await modelConfigsRpc({});
      setRememberedModelConfigs(result.configs);
    } catch {
      // Memory is optional; keep the current map when the daemon is unavailable.
    }
  }, [modelConfigsRpc, rememberModelConfig]);

  useEffect(() => {
    void loadModelConfigs();
  }, [loadModelConfigs]);

  const mainAgent = useAgent(agentId, (value) => ({
    title: value.title,
    provider: value.provider,
    model: value.model,
    cwd: value.cwd,
    currentModeId: value.currentModeId,
    thinkingOptionId: value.thinkingOptionId,
  }));
  const [mainRuntime, setMainRuntime] = useState<{
    modeId: string | null;
    featureValues: Record<string, unknown>;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void paseo.agents
      .ref(agentId)
      .refresh()
      .then((snapshot) => {
        if (cancelled || !snapshot) return;
        setMainRuntime({
          modeId: snapshot.agent.currentModeId ?? null,
          featureValues: agentFeatureValues(snapshot.agent),
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [paseo, agentId]);

  /* ---------------- 线程数据 ---------------- */

  const [threads, setThreads] = useState<ThreadView[]>([]);
  const threadsRef = useRef<ThreadView[]>([]);
  const [threadStatuses, setThreadStatuses] = useState<Record<string, ThreadRuntimeStatus>>({});
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const newThreadIntentRef = useRef(0);
  const [threadModalOpen, setThreadModalOpen] = useState(false);
  const [headerWidth, setHeaderWidth] = useState(0);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<ImagePreviewRequest | null>(null);
  useEffect(() => onImagePreviewRequest(setPreviewImage), []);
  const [threadQuery, setThreadQuery] = useState("");
  const [threadMenuId, setThreadMenuId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ThreadView | null>(null);
  const [renameText, setRenameText] = useState("");

  const refresh = useCallback(async (): Promise<ThreadView[] | null> => {
    try {
      const result = await listRpc({ mainAgentId: agentId });
      setThreads(result.threads);
      setThreadStatuses(result.threadStatuses ?? {});
      setSelectedId((current) => {
        // null = 用户主动处于「新会话」状态（点了 +），刷新时绝不自动跳走。
        if (current === null) return null;
        if (current && result.threads.some((thread) => thread.id === current)) return current;
        // undefined（未决）或选中线程已失效：回落到第一个可用线程。
        return result.threads.find((thread) => thread.state === "open")?.id ?? undefined;
      });
      return result.threads;
    } catch {
      // daemon 暂不可用：保留现有列表
      return null;
    }
  }, [listRpc, agentId]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  // agent_update 实时更新线程状态；线程列表元数据每 60 秒兜底刷新。
  useEffect(() => {
    const unsubscribe = paseo.agents.subscribe((update) => {
      if (update.kind === "remove") {
        const thread = threadsRef.current.find((entry) => entry.agentId === update.agentId);
        if (thread) {
          setThreadStatuses((current) =>
            current[thread.id] === "closed" ? current : { ...current, [thread.id]: "closed" },
          );
        }
        return;
      }
      const agent = update.agent;
      if (agent.labels?.sidekick !== "1" || agent.labels["sidekick.main"] !== agentId) return;
      const threadId = agent.labels["sidekick.thread"];
      if (!threadId) return;
      if (!threadsRef.current.some((thread) => thread.id === threadId)) {
        void refresh();
        return;
      }
      const status = agent.archivedAt ? "closed" : agent.status;
      setThreadStatuses((current) =>
        current[threadId] === status ? current : { ...current, [threadId]: status },
      );
      setThreads((current) =>
        current.map((thread) => {
          if (thread.id !== threadId) return thread;
          const metadata = agent.metadata ?? {};
          return {
            ...thread,
            title:
              typeof metadata["bytheway.title"] === "string"
                ? metadata["bytheway.title"]
                : thread.title,
            pinned:
              typeof metadata["bytheway.pinned"] === "boolean"
                ? metadata["bytheway.pinned"]
                : thread.pinned,
            model: agent.model ?? thread.model,
            modeId: agent.currentModeId ?? thread.modeId,
            thinkingOptionId: agent.thinkingOptionId ?? null,
            featureValues: agentFeatureValues(agent),
            state: agent.archivedAt ? "stopped" : thread.state,
            updatedAt: Date.now(),
          };
        }),
      );
    });
    return unsubscribe;
  }, [paseo, agentId, refresh]);

  // 命令创建/继续的线程：立即刷新列表并选中，不等 20s 轮询。
  // 覆盖两种场景：面板挂载时消费暂存请求；面板已打开时接收实时信号。
  useEffect(() => {
    let cancelled = false;
    let latestRequest = 0;

    const apply = async (threadId: string) => {
      const request = ++latestRequest;
      const intentVersion = newThreadIntentRef.current;
      let list = await refresh();
      if (cancelled || request !== latestRequest || intentVersion !== newThreadIntentRef.current) return;
      // 线程刚写入注册表时列表可能慢半拍，重试一次再放弃。
      if (!list?.some((thread) => thread.id === threadId)) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        if (cancelled || request !== latestRequest || intentVersion !== newThreadIntentRef.current) return;
        list = await refresh();
      }
      if (cancelled || request !== latestRequest || intentVersion !== newThreadIntentRef.current) return;
      if (!list?.some((thread) => thread.id === threadId)) return;
      setSelectedId(threadId);
      takePendingThreadFocus(agentId, threadId);
    };

    const initial = peekPendingThreadFocus(agentId);
    if (initial) void apply(initial);

    const unsubscribe = onThreadFocusRequest((request) => {
      if (request.mainAgentId !== agentId) return;
      void apply(request.threadId);
    });
    return () => {
      cancelled = true;
      latestRequest += 1;
      unsubscribe();
    };
  }, [agentId, refresh]);

  const selected = useMemo(
    () => threads.find((thread) => thread.id === selectedId) ?? null,
    [threads, selectedId],
  );
  const AgentChatView =
    isAgentChatMode && HostAgentChat !== null && selected?.state === "open"
      ? HostAgentChat
      : null;
  const agentChatActive = AgentChatView !== null;
  const composerSelector = useMemo(
    () => ({ agentId: selected?.agentId ?? "" }),
    [selected?.agentId],
  );
  const threadComposer = useComposers(composerSelector)[0] ?? null;

  /** 服务端权威的线程运行态（列表 RPC 轮询 + running 标记）。 */
  const statusOf = (thread: ThreadView): ThreadRuntimeStatus =>
    threadStatuses[thread.id] ?? (thread.state === "open" ? "idle" : "closed");
  const agentRunning = selected ? statusOf(selected) === "running" : false;

  const streamAgentId = selected && selected.state === "open" ? selected.agentId : null;
  const stream = useThreadStream(streamAgentId);
  const subagents = useSidekickSubagents(
    selected?.agentId ?? null,
    stream.state.items,
    selected?.provider ?? null,
  );
  const turn = stream.state.turn;
  const busy = turn.status === "running";
  /** 权威忙碌态：流状态与服务端列表任一为运行中即认为在跑。 */
  const running = busy || agentRunning;
  const connection = stream.state.connection;

  const openSubagentRow = useCallback(
    (row: SubagentRow) => {
      if (row.kind === "paseo") {
        navigation?.openAgent({ agentId: row.id });
        return;
      }
      const hostNavigation = navigation as
        | (typeof navigation & {
            openProviderSubagent?: (input: {
              parentAgentId: string;
              subagentId: string;
              serverId?: string;
            }) => void;
          })
        | undefined;
      if (hostNavigation?.openProviderSubagent) {
        hostNavigation.openProviderSubagent({
          parentAgentId: row.parentAgentId,
          subagentId: row.id,
        });
        return;
      }
      // Older hosts expose only openAgent. The parent opens with Paseo's native
      // Subagents pill, from which the provider subagent can be opened.
      if (selected) {
        navigation?.openAgent({ agentId: selected.agentId });
        toast.show(t.subagentsOpenParentHint, { variant: "info" });
      }
    },
    [navigation, selected, t, toast],
  );

  const openFeedback = useCallback(() => {
    void openExternalUrl(FEEDBACK_URL).catch(() => {
      toast.error(t.linkOpenFailed);
    });
  }, [t, toast]);

  const openPluginSettings = useCallback(() => {
    if (!openSidekickSettings()) {
      toast.show(t.settingsFallbackHint, { variant: "info" });
    }
  }, [t, toast]);

  // turn 结束后刷新一次，让状态圆点尽快更新
  useEffect(() => {
    if (turn.status === "completed" || turn.status === "failed" || turn.status === "canceled") {
      void refresh();
    }
  }, [turn.status, refresh]);

  /* ---------------- 滚动跟随 ---------------- */

  const listRef = useRef<{
    scrollToOffset?: (options: { offset: number; animated?: boolean }) => void;
  } | null>(null);
  const followRef = useRef(true);
  const lastOffsetRef = useRef(0);
  const lastContentHeightRef = useRef(0);
  const contentHeightRef = useRef(0);
  const viewportHeightRef = useRef(0);
  /** 我们自己发起的贴底目标；用于消费由此产生的 scroll 事件。 */
  const programmaticTargetRef = useRef<number | null>(null);
  const [showJump, setShowJump] = useState(false);

  /**
   * 用真实 contentSize/viewport 计算偏移，不再使用 FlatList.scrollToEnd()。
   * VirtualizedList.scrollToEnd() 依赖最后一个 cell 的已测量高度；流式 Markdown
   * 增高时该值会落后，目标可能落在当前底部之上，进而被 onScroll 误判成用户上滚。
   */
  const scrollToBottom = useCallback((animated: boolean) => {
    // 首次挂载尚无 contentSize 时不要误滚到顶部。
    if (contentHeightRef.current <= 0) return;
    const target = bottomOffset(contentHeightRef.current, viewportHeightRef.current);
    programmaticTargetRef.current = target;
    listRef.current?.scrollToOffset?.({ offset: target, animated });
  }, []);

  const onScroll = useCallback(
    (event: {
      nativeEvent: {
        contentOffset: { y: number };
        layoutMeasurement: { height: number };
        contentSize: { height: number };
      };
    }) => {
      const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
      viewportHeightRef.current = layoutMeasurement.height;
      const result = nextScrollFollow({
        state: {
          following: followRef.current,
          previousOffset: lastOffsetRef.current,
          previousContentHeight: lastContentHeightRef.current,
        },
        sample: {
          offset: contentOffset.y,
          contentHeight: contentSize.height,
          viewportHeight: layoutMeasurement.height,
        },
        programmaticTarget: programmaticTargetRef.current,
      });
      if (result.programmaticHandled) programmaticTargetRef.current = null;
      lastOffsetRef.current = result.offset;
      lastContentHeightRef.current = result.contentHeight;
      if (followRef.current !== result.following) {
        followRef.current = result.following;
        setShowJump(result.jumpVisible);
        // 用户上滑或回到底部后，旧的程序目标不再可信。
        programmaticTargetRef.current = null;
      }
    },
    [],
  );

  const items = useMemo(
    () =>
      groupToolCalls(stream.state.items, chatDisplay, {
        activeTurnId: turn.status === "running" ? turn.turnId : null,
        keepLastTurnOpen: turn.status === "running",
      }),
    [stream.state.items, chatDisplay, turn.status, turn.turnId],
  );
  const finalAssistantKeys = useMemo(() => {
    const byTurn = new Map<string, string>();
    for (const item of stream.state.items) {
      if (item.kind === "assistant" && item.turnId && item.phase === "complete") {
        byTurn.set(item.turnId, item.key);
      }
    }
    return byTurn;
  }, [stream.state.items]);

  // 切换线程：重置为贴底
  useEffect(() => {
    followRef.current = true;
    setShowJump(false);
    lastOffsetRef.current = 0;
    lastContentHeightRef.current = 0;
    // 保留上一次 contentHeight：若新旧线程内容高度相同，onContentSizeChange
    // 可能不再触发；旧值用于立即滚底，浏览器会按新内容自动 clamp。
    programmaticTargetRef.current = null;
    scrollToBottom(false);
  }, [selectedId, scrollToBottom]);

  // 新内容 / 回合状态变化：只要用户没有手动上滑，始终保持在底部
  useEffect(() => {
    if (followRef.current) scrollToBottom(false);
  }, [items, turn.status, scrollToBottom]);

  // 运行中兜底贴底：覆盖流式布局的零散增高
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (followRef.current) scrollToBottom(false);
    }, 350);
    return () => clearInterval(timer);
  }, [running, scrollToBottom]);

  /* ---------------- 输入区状态 ---------------- */

  const [input, setInput] = useState("");
  const composerRows = Math.min(
    8,
    Math.max(
      1,
      input
        .split("\n")
        .reduce(
          (count, line) => count + Math.max(1, Math.ceil(line.length / (compact ? 24 : 40))),
          0,
        ),
    ),
  );
  const [modelOverride, setModelOverride] = useState<string | null>(null);
  const [thinkingChoice, setThinkingChoice] = useState<ThinkingChoice>({ mode: "follow" });
  const [thinkingModalOpen, setThinkingModalOpen] = useState(false);
  const [modeCatalog, setModeCatalog] = useState<ProviderModeLike[]>([]);
  const [featureCatalog, setFeatureCatalog] = useState<ProviderFeatureLike[]>([]);
  const [selectedModeId, setSelectedModeId] = useState<string | null>(null);
  const [featureValues, setFeatureValues] = useState<Record<string, unknown>>({});
  const [modeTouched, setModeTouched] = useState(false);
  const [featuresTouched, setFeaturesTouched] = useState(false);
  const [modeModalOpen, setModeModalOpen] = useState(false);
  const [featureModalId, setFeatureModalId] = useState<string | null>(null);
  const [controlsKey, setControlsKey] = useState<string | null>(null);
  const restoredModelKeyRef = useRef<string | null>(null);
  const [providerCatalog, setProviderCatalog] = useState<
    Array<{ id: string; label: string; models: ModelOption[] }>
  >([]);
  const [pickerProvider, setPickerProvider] = useState<string | null>(null);
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [runSettingsOpen, setRunSettingsOpen] = useState(false);
  const [composerRowWidth, setComposerRowWidth] = useState(0);
  const [modelQuery, setModelQuery] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [stopHint, setStopHint] = useState<string | null>(null);
  const [responding, setResponding] = useState(false);
  const [backgroundWork, setBackgroundWork] = useState<BackgroundWorkItem[]>([]);
  const [stoppingBackground, setStoppingBackground] = useState(false);

  /* ---------------- 附件（仅 web） ---------------- */

  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const pendingAttachmentsRef = useRef(pendingAttachments);
  useEffect(() => {
    pendingAttachmentsRef.current = pendingAttachments;
  }, [pendingAttachments]);
  useEffect(
    () => () => {
      for (const item of pendingAttachmentsRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    },
    [],
  );

  const attachmentErrorText = useCallback(
    (code: AttachmentErrorCode): string => {
      switch (code) {
        case "tooLarge":
          return t.attachmentTooLarge(MAX_ATTACHMENT_BYTES / 1024 / 1024);
        case "empty":
          return t.attachmentEmpty;
        case "tooMany":
          return t.tooManyAttachments(MAX_ATTACHMENT_COUNT);
        case "totalTooLarge":
          return t.attachmentsTotalTooLarge(MAX_TOTAL_ATTACHMENT_BYTES / 1024 / 1024);
        default:
          return t.attachmentReadFailed;
      }
    },
    [t],
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const read: PendingAttachment[] = [];
      for (const file of files) {
        try {
          const attachment = await fileToUserAttachment(file);
          read.push({
            ...attachment,
            id: newRequestId(),
            size: file.size,
            previewUrl: attachment.kind === "image" ? URL.createObjectURL(file) : null,
          });
        } catch (error) {
          toast.error(
            attachmentErrorText(error instanceof AttachmentError ? error.code : "readFailed"),
          );
        }
      }
      if (read.length === 0) return;
      const limitError = checkAttachmentLimits(pendingAttachments, read);
      if (limitError) {
        for (const item of read) {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        }
        toast.error(attachmentErrorText(limitError));
        return;
      }
      setPendingAttachments([...pendingAttachments, ...read]);
    },
    [pendingAttachments, attachmentErrorText, toast],
  );

  const removePendingAttachment = useCallback(
    (id: string) => {
      const target = pendingAttachments.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      setPendingAttachments(pendingAttachments.filter((item) => item.id !== id));
    },
    [pendingAttachments],
  );

  const attachFiles = useCallback(() => {
    void (async () => {
      await addFiles(await pickFilesFromDialog());
    })();
  }, [addFiles]);

  // 剪贴板粘贴图片/文件：有文件时拦截默认粘贴，纯文本不干预。
  useEffect(() => {
    if (!attachmentsSupported()) return;
    const node = inputRef.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = clipboardFiles(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      void addFiles(files);
    };
    node.addEventListener("paste", onPaste);
    return () => node.removeEventListener("paste", onPaste);
  }, [addFiles]);

  useEffect(() => {
    if (!selected?.agentId) {
      setBackgroundWork([]);
      return;
    }
    let active = true;
    const unsubscribe = paseo.agents.ref(selected.agentId).backgroundWork.subscribe(
      (items) => {
        if (active) setBackgroundWork(items);
      },
      { onError: () => {
        if (active) setBackgroundWork([]);
      } },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [paseo, selected?.agentId]);

  useEffect(() => {
    setModelOverride(null);
    setModeTouched(false);
    setFeaturesTouched(false);
    restoredModelKeyRef.current = null;
    setStopHint(null);
    setSendError(null);
  }, [selectedId]);

  // /btw-new 空提示词：进入新线程草稿（不创建 agent），允许先选 provider/model。
  useEffect(() => {
    const enterNewThread = () => {
      newThreadIntentRef.current += 1;
      takePendingThreadFocus(agentId);
      setSelectedId(null);
      setInput("");
    };
    if (takePendingNewThread(agentId)) enterNewThread();
    return onNewThreadRequest((mainAgentId) => {
      if (mainAgentId !== agentId) return;
      takePendingNewThread(mainAgentId);
      enterNewThread();
    });
  }, [agentId]);

  // 跨 Provider 模型目录：一次 snapshot 取全部，失败时退回主会话 provider
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      type SnapshotEntry = {
        provider: string;
        label?: string;
        enabled?: boolean;
        status?: string;
        models?: Array<{
          id: string;
          label: string;
          isSelectable?: boolean;
          thinkingOptions?: ThinkingOption[];
          defaultThinkingOptionId?: string;
        }>;
      };
      try {
        const result = await paseo.providers.snapshot();
        const entries = ((result as unknown as { entries?: SnapshotEntry[] }).entries ?? [])
          .filter((entry) => entry.enabled !== false && entry.status === "ready")
          .map((entry) => ({
            id: entry.provider,
            label: entry.label || entry.provider,
            models: (entry.models ?? [])
              .filter((model) => model.isSelectable !== false)
              .map((model) => ({
                id: model.id,
                label: model.label,
                thinkingOptions: model.thinkingOptions ?? [],
                ...(model.defaultThinkingOptionId ? { defaultThinkingOptionId: model.defaultThinkingOptionId } : {}),
              })),
          }))
          .filter((entry) => entry.models.length > 0);
        if (entries.length > 0) {
          if (!cancelled) setProviderCatalog(entries);
          return;
        }
        throw new Error("snapshot empty");
      } catch {
        const provider = mainAgent?.provider;
        if (!provider) {
          if (!cancelled) setProviderCatalog([]);
          return;
        }
        try {
          const result = await paseo.providers.listModels(provider);
          const models = (result.models ?? [])
            .filter((model) => model.isSelectable !== false)
            .map((model) => ({
              id: model.id,
              label: model.label,
              thinkingOptions: model.thinkingOptions ?? [],
              ...(model.defaultThinkingOptionId ? { defaultThinkingOptionId: model.defaultThinkingOptionId } : {}),
            }));
          if (!cancelled) setProviderCatalog([{ id: provider, label: provider, models }]);
        } catch {
          if (!cancelled) setProviderCatalog([]);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [paseo, mainAgent?.provider]);

  const splitModel = (value: string): { provider: string | null; model: string } => {
    const slash = value.indexOf("/");
    return slash > 0 ? { provider: value.slice(0, slash), model: value.slice(slash + 1) } : { provider: null, model: value };
  };
  const overrideSplit = modelOverride ? splitModel(modelOverride) : null;
  const providerLocked = selected != null;
  const lockedProvider = selected?.provider ?? null;
  const modelChangedSameProvider =
    selected != null &&
    overrideSplit != null &&
    overrideSplit.provider === selected.provider &&
    overrideSplit.model !== selected.model;
  const modelChangedOtherProvider =
    selected != null &&
    overrideSplit != null &&
    overrideSplit.provider != null &&
    overrideSplit.provider !== selected.provider;
  const targetProvider = providerLocked
    ? (overrideSplit?.provider ?? selected?.provider ?? null)
    : (overrideSplit?.provider ?? mainAgent?.provider ?? null);
  const targetModel = providerLocked
    ? (overrideSplit?.model ?? selected?.model ?? "")
    : (overrideSplit?.model ?? mainAgent?.model ?? "");
  const targetMatchesMain =
    Boolean(mainAgent?.provider) &&
    targetProvider === mainAgent?.provider &&
    targetModel === (mainAgent?.model ?? "");
  const targetModelOption = providerCatalog
    .find((entry) => entry.id === targetProvider)
    ?.models.find((model) => model.id === targetModel);
  const targetThinkingOptions = targetModelOption?.thinkingOptions ?? NO_THINKING_OPTIONS;
  const mainModelOption = providerCatalog
    .find((entry) => entry.id === mainAgent?.provider)
    ?.models.find((model) => model.id === (mainAgent?.model ?? ""));
  const mainThinkingOptionId =
    mainAgent?.thinkingOptionId ??
    mainModelOption?.defaultThinkingOptionId ??
    mainModelOption?.thinkingOptions?.find((option) => option.isDefault)?.id ??
    null;
  const mainThinkingLabel =
    mainModelOption?.thinkingOptions?.find((option) => option.id === mainThinkingOptionId)?.label ??
    mainThinkingOptionId;

  useEffect(() => {
    if (!selectedId) {
      setThinkingChoice({ mode: "follow" });
      return;
    }
    if (!selected) return;
    if (selected.thinkingOptionId) {
      setThinkingChoice({ mode: "option", id: selected.thinkingOptionId });
    } else {
      setThinkingChoice(thinkingChoiceForModelTarget(targetMatchesMain));
    }
  }, [
    selectedId,
    selected?.thinkingOptionId,
    selected?.provider,
    selected?.model,
    mainAgent?.provider,
    mainAgent?.model,
  ]);

  const targetKey = targetProvider && targetModel ? `${targetProvider}/${targetModel}` : null;
  const thinkingDraftOptionId =
    thinkingChoice.mode === "follow"
      ? targetMatchesMain
        ? mainThinkingOptionId
        : null
      : thinkingChoice.id;

  useEffect(() => {
    let cancelled = false;
    if (!targetProvider || !targetModel || !mainAgent?.cwd) {
      setModeCatalog([]);
      setFeatureCatalog([]);
      setControlsKey(null);
      return;
    }
    setFeatureCatalog([]);
    setControlsKey(null);
    const load = async () => {
      const [modeResult, featureResult] = await Promise.all([
        paseo.providers.listModes(targetProvider).catch(() => null),
        paseo.providers
          .listFeatures({
            provider: `${targetProvider}/${targetModel}`,
            cwd: mainAgent.cwd,
            ...(selectedModeId ? { modeId: selectedModeId } : {}),
            ...(thinkingDraftOptionId ? { thinkingOptionId: thinkingDraftOptionId } : {}),
          })
          .catch(() => null),
      ]);
      if (cancelled) return;
      setModeCatalog((modeResult?.modes ?? []) as ProviderModeLike[]);
      const features = (featureResult?.features ?? []) as ProviderFeatureLike[];
      setFeatureCatalog(features);
      setFeatureValues((current) => mergeFeatureDefaults(current, features));
      setControlsKey(`${targetProvider}/${targetModel}`);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    paseo,
    targetProvider,
    targetModel,
    mainAgent?.cwd,
    selectedModeId,
    thinkingChoice.mode,
    thinkingDraftOptionId,
  ]);

  const selectedFeatureValuesKey = JSON.stringify(
    Object.entries(selected?.featureValues ?? {}).sort(([left], [right]) => left.localeCompare(right)),
  );

  useEffect(() => {
    if (!selected) return;
    setSelectedModeId(selected.modeId ?? null);
    setFeatureValues(selected.featureValues ?? {});
    setModeTouched(false);
    setFeaturesTouched(false);
  }, [selectedId, selected?.modeId, selectedFeatureValuesKey]);

  useEffect(() => {
    if (selected) return;
    const currentKey =
      targetProvider && targetModel ? modelConfigKey(targetProvider, targetModel) : null;
    if (currentKey && restoredModelKeyRef.current === currentKey) return;
    if (modeTouched || featuresTouched) return;
    const followMain = targetMatchesMain;
    setSelectedModeId(
      followMain ? mainRuntime?.modeId ?? mainAgent?.currentModeId ?? null : null,
    );
    setFeatureValues(followMain ? mainRuntime?.featureValues ?? {} : {});
    setModeTouched(false);
    setFeaturesTouched(false);
  }, [
    selectedId,
    targetMatchesMain,
    mainRuntime,
    mainAgent?.currentModeId,
    targetProvider,
    targetModel,
    modeTouched,
    featuresTouched,
  ]);

  const thinkingOptionLabel = (id: string | null): string => {
    if (id === null) return t.thinkingDefault;
    return targetThinkingOptions.find((option) => option.id === id)?.label ?? id;
  };
  const thinkingChipLabel =
    thinkingChoice.mode === "follow"
      ? `${t.thinkingFollow}${mainThinkingLabel ? ` · ${mainThinkingLabel}` : ""}`
      : thinkingOptionLabel(thinkingChoice.id);

  const controlsReady = controlsKey === targetKey;

  useEffect(() => {
    if (!controlsReady || modeCatalog.length === 0) return;
    if (selectedModeId !== null && !modeCatalog.some((mode) => mode.id === selectedModeId)) {
      setSelectedModeId(null);
      setModeTouched(true);
    }
  }, [controlsReady, modeCatalog, selectedModeId]);

  useEffect(() => {
    if (!controlsReady || targetThinkingOptions.length === 0) return;
    if (
      thinkingChoice.mode === "option" &&
      thinkingChoice.id !== null &&
      !targetThinkingOptions.some((option) => option.id === thinkingChoice.id)
    ) {
      setThinkingChoice({ mode: "option", id: null });
    }
  }, [controlsReady, targetThinkingOptions, thinkingChoice]);

  const currentMode = modeCatalog.find((mode) => mode.id === selectedModeId) ?? null;
  const currentModeLabel = currentMode?.label ?? selectedModeId ?? t.providerDefault;
  const requestThreadMode =
    selected?.mode ?? (currentMode ? threadModeForProviderMode(currentMode) : "work");
  const modeControlChanged =
    selected?.state === "open" && (selectedModeId ?? null) !== (selected.modeId ?? null);
  const featureControlChanged =
    selected?.state === "open" &&
    controlsReady &&
    !sameFeatureValues(featureValues, selected?.featureValues ?? {});
  const controlsChanged = modeControlChanged || featureControlChanged;
  const featureModal =
    featureModalId === null
      ? null
      : featureCatalog.find((feature) => feature.id === featureModalId) ?? null;

  // 同一 Provider 换模型/思考/Mode/Features = 原地经 composer 应用；跨 Provider 仅新线程可用
  const willContinue =
    Boolean(selected) && selected?.state === "open" && !modelChangedOtherProvider;
  const thinkingRequest = resolveThinkingRequest(
    thinkingChoice,
    mainThinkingOptionId,
    targetMatchesMain,
    selected?.thinkingOptionId,
  );
  const thinkingWillChange = selected?.state === "open" && thinkingRequest !== undefined;

  // 底部提示：仅在有实际指导意义时显示（继续现有线程时不再显示"将发送到…"）
  const hintText = running
    ? null
    : selected && selected.state === "stopped"
      ? t.willRebuild
      : selected && selected.state === "open" && modelChangedOtherProvider
        ? t.willNewThreadChanged
        : selected && selected.state === "open" && modelChangedSameProvider
          ? t.willSwitchModel(overrideSplit?.model ?? "")
          : selected && thinkingWillChange
            ? t.willSwitchThinking(
                thinkingRequest === null
                  ? t.thinkingDefault
                  : targetThinkingOptions.find((option) => option.id === thinkingRequest)?.label ??
                    thinkingRequest ??"",
              )
          : selected && controlsChanged
            ? t.willSwitchControls
            : !selected
              ? t.willNewThread
              : null;

  const followNewThreadConfig = !selected && targetMatchesMain;
  const sentModeId = followNewThreadConfig && !modeTouched ? undefined : selectedModeId;
  const sentFeatureValues =
    controlsReady && !(followNewThreadConfig && !featuresTouched) ? featureValues : undefined;
  const defaultTargetThinkingId =
    targetModelOption?.defaultThinkingOptionId ??
    targetThinkingOptions.find((option) => option.isDefault)?.id ??
    null;

  const applyThreadConfig = useCallback(async (): Promise<void> => {
    if (!selected || selected.state !== "open" || !willContinue) return;
    if (!modelChangedSameProvider && !thinkingWillChange && !controlsChanged) return;
    if (!threadComposer) {
      throw new Error("运行配置切换失败：无法连接该侧聊 agent，请刷新后重试");
    }
    try {
      if (modelChangedSameProvider) await threadComposer.setModel(targetModel);
      if (thinkingWillChange) {
        const thinkingId = thinkingRequest ?? defaultTargetThinkingId;
        if (!(modelChangedSameProvider && thinkingId === null)) {
          await threadComposer.setThinking(thinkingId as unknown as string);
        }
      }
      if (modeControlChanged) {
        const modeId = selectedModeId ?? defaultProviderModeId(modeCatalog);
        if (!modeId) throw new Error("无法解析 provider 默认模式");
        await threadComposer.setMode(modeId);
      }
      if (featureControlChanged) {
        await threadComposer.setOptions(
          featureValues as Parameters<typeof threadComposer.setOptions>[0],
        );
      }
    } catch (error) {
      throw new Error(`运行配置切换失败：${messageOf(error)}`);
    }
  }, [
    selected,
    willContinue,
    modelChangedSameProvider,
    thinkingWillChange,
    controlsChanged,
    threadComposer,
    targetModel,
    thinkingRequest,
    defaultTargetThinkingId,
    modeControlChanged,
    selectedModeId,
    modeCatalog,
    featureControlChanged,
    featureValues,
  ]);

  const send = useCallback(async () => {
    const question = input.trim();
    if ((!question && pendingAttachments.length === 0) || sending) return;
    const attachments = pendingAttachments.map(({ kind, fileName, mimeType, data }) => ({
      kind,
      fileName,
      mimeType,
      data,
    }));
    setSending(true);
    setSendError(null);
    try {
      await applyThreadConfig();
      const result =
        selected && selected.state === "stopped"
          ? await rebuildRpc({
              threadId: selected.id,
              question,
              ...(attachments.length > 0 ? { attachments } : {}),
              ...(willContinue
                ? {}
                : {
                    model: modelOverride ?? undefined,
                    modeId: sentModeId,
                    ...(thinkingRequest !== undefined ? { thinkingOptionId: thinkingRequest } : {}),
                    ...(sentFeatureValues !== undefined ? { featureValues: sentFeatureValues } : {}),
                  }),
            })
          : await askRpc({
              mainAgentId: agentId,
              question,
              ...(attachments.length > 0 ? { attachments } : {}),
              mode: requestThreadMode,
              target: willContinue && selected ? { kind: "continue", threadId: selected.id } : { kind: "new" },
              ...(willContinue
                ? {}
                : {
                    model: modelOverride ?? undefined,
                    modeId: sentModeId,
                    ...(thinkingRequest !== undefined ? { thinkingOptionId: thinkingRequest } : {}),
                    ...(sentFeatureValues !== undefined ? { featureValues: sentFeatureValues } : {}),
                  }),
              continuationOf:
                !willContinue && selected && selected.state === "open" ? selected.agentId : undefined,
              clientRequestId: newRequestId(),
            });
      setInput("");
      for (const item of pendingAttachments) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      setPendingAttachments([]);
      followRef.current = true;
      setShowJump(false);
      await refresh();
      setSelectedId(result.threadId);
      void loadModelConfigs();
      if ("behavior" in result) {
        if (result.behavior === "interrupt") {
          toast.show(t.sentInterruptToast, { variant: "info" });
        } else if (result.behavior === "queue") {
          toast.show(t.sentQueueToast, { variant: "info" });
        }
      }
    } catch (error) {
      setSendError(messageOf(error));
    } finally {
      setSending(false);
    }
  }, [
    input,
    pendingAttachments,
    sending,
    applyThreadConfig,
    askRpc,
    rebuildRpc,
    agentId,
    requestThreadMode,
    willContinue,
    selected,
    modelOverride,
    sentModeId,
    thinkingRequest,
    sentFeatureValues,
    refresh,
    loadModelConfigs,
    toast,
    t,
  ]);

  // 对齐 Paseo 主输入框：web 上 Enter 发送、Shift+Enter 换行（跳过 IME 组字）
  const onComposerKeyPress = useCallback(
    (event: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
      const native = event.nativeEvent as typeof event.nativeEvent & {
        shiftKey?: boolean;
        isComposing?: boolean;
        keyCode?: number;
      };
      if (native.isComposing || native.keyCode === 229) return;
      if (native.key !== "Enter" || native.shiftKey) return;
      event.preventDefault?.();
      void send();
    },
    [send],
  );

  const stop = useCallback(async () => {
    if (!selected || stopping) return;
    setStopping(true);
    setStopHint(null);
    try {
      if (!experimentalCancel) {
        setStopHint(t.stopIneffective);
        return;
      }
      const result = await cancelRpc({ threadId: selected.id });
      if (!result.requested) {
        setStopHint(result.note);
        return;
      }
      const startedAt = Date.now();
      let stopped = false;
      while (Date.now() - startedAt < 5000) {
        const snapshot = await paseo.agents.ref(selected.agentId).refresh();
        if (!snapshot || snapshot.agent.status !== "running") {
          stopped = true;
          break;
        }
        await sleep(900);
      }
      if (stopped) {
        toast.show(t.stoppedToast, { variant: "success" });
        void stream.refetch();
      } else {
        setStopHint(t.stopIneffective);
      }
    } catch (error) {
      setStopHint(messageOf(error));
    } finally {
      setStopping(false);
    }
  }, [selected, stopping, cancelRpc, paseo, toast, stream, t, experimentalCancel]);

  const stopBackgroundWork = useCallback(async () => {
    if (!selected || stoppingBackground) return;
    const stoppable = backgroundWork.filter((item) => item.canStop !== false);
    if (stoppable.length === 0) return;
    setStoppingBackground(true);
    try {
      await Promise.allSettled(
        stoppable.map((item) => paseo.agents.ref(selected.agentId).backgroundWork.stop(item)),
      );
      toast.show(t.stoppedToast, { variant: "success" });
    } catch (error) {
      toast.show(t.subagentsActionFailed(messageOf(error)), { variant: "error" });
    } finally {
      setStoppingBackground(false);
    }
  }, [selected, stoppingBackground, backgroundWork, paseo, toast, t]);

  const archiveSelected = useCallback(
    async (threadId: string) => {
      try {
        await archiveRpc({ threadId });
        // 归档的是当前线程：先清选中，refresh 会落到下一个 open 线程（没有则新建态）
        setSelectedId((current) => (current === threadId ? undefined : current));
        toast.show(t.archivedToast, { variant: "info" });
        await refresh();
      } catch (error) {
        toast.error(t.archiveFailed(messageOf(error)));
      }
    },
    [archiveRpc, toast, refresh, t],
  );

  const saveRename = useCallback(async () => {
    const target = renameTarget;
    const title = renameText.trim();
    if (!target || !title) return;
    try {
      await renameRpc({ threadId: target.id, title });
      toast.show(t.renamedToast, { variant: "success" });
      setRenameTarget(null);
      await refresh();
    } catch (error) {
      toast.error(t.renameFailed(messageOf(error)));
    }
  }, [renameTarget, renameText, renameRpc, toast, refresh, t]);

  const onRespondPermission = useCallback(
    async (response: {
      behavior: "allow" | "deny";
      selectedActionId?: string;
      updatedInput?: Record<string, unknown>;
    }) => {
      const pending = stream.state.permissions[0];
      if (!pending || responding) return;
      setResponding(true);
      try {
        await stream.respondPermission(pending.id, response);
      } catch (error) {
        toast.error(t.permissionFailed(messageOf(error)));
      } finally {
        setResponding(false);
      }
    },
    [stream, responding, toast, t],
  );

  /* ---------------- 样式 ---------------- */

  const styles = useMemo(
    () => ({
      root: { flex: 1, backgroundColor: theme.colors.surface0 },
      header: {
        paddingHorizontal: compact ? 12 : 14,
        paddingVertical: 8,
        gap: 8,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      },
      headerRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
      headerMenu: {
        position: "absolute" as const,
        top: 36,
        right: 0,
        zIndex: 200,
        minWidth: 180,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface0,
        padding: 4,
        gap: 2,
        shadowColor: "#000",
        shadowOpacity: 0.2,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 8,
      },
      headerMenuItem: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        borderRadius: 6,
        paddingHorizontal: 8,
        paddingVertical: 8,
      },
      headerMenuItemText: {
        color: theme.colors.foreground,
        fontSize: 12,
      },
      muted: { color: theme.colors.foregroundMuted, fontSize: compact ? 11 : 11.5 },
      tab: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 4,
        minHeight: compact ? 28 : 30,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        paddingHorizontal: 10,
        paddingVertical: 6,
        flexShrink: 1,
      },
      iconButton: {
        minWidth: compact ? 30 : 32,
        minHeight: compact ? 30 : 32,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.border,
        paddingHorizontal: 7,
        paddingVertical: 6,
        alignItems: "center" as const,
        justifyContent: "center" as const,
      },
      transcript: { flex: 1 },
      transcriptContent: {
        paddingHorizontal: compact ? 12 : 16,
        paddingVertical: 8,
        gap: compact ? 6 : 8,
      },
      composer: {
        paddingHorizontal: compact ? 12 : 14,
        paddingVertical: 8,
        gap: 6,
        backgroundColor: theme.colors.surface0,
      },
      input: {
        minHeight: 40,
        maxHeight: 140,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        color: theme.colors.foreground,
        paddingHorizontal: 12,
        paddingVertical: 9,
        fontSize: compact ? 13 : 13.5,
      },
      composerInputWrap: {
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 10,
        backgroundColor: theme.colors.surface1,
        paddingHorizontal: 10,
        paddingTop: 8,
        paddingBottom: 6,
        gap: 6,
      },
      composerInput: {
        minHeight: 36,
        maxHeight: 140,
        color: theme.colors.foreground,
        paddingHorizontal: 0,
        paddingVertical: 0,
        fontSize: compact ? 13 : 13.5,
        outlineWidth: 0,
      },
      composerChip: {
        minHeight: 26,
        minWidth: 0,
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 4,
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 4,
        flexShrink: 1,
      },
      chip: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 4,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: theme.colors.border,
        paddingHorizontal: 8,
        paddingVertical: 4,
        flexShrink: 0,
      },
      composerRow: {
        flexDirection: "row" as const,
        flexWrap: "nowrap" as const,
        alignItems: "center" as const,
        gap: 5,
      },
      attachmentRow: {
        flexDirection: "row" as const,
        flexWrap: "wrap" as const,
        gap: 6,
      },
      attachmentChip: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 6,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        paddingHorizontal: 7,
        paddingVertical: 5,
        maxWidth: 240,
      },
      attachmentThumb: {
        width: 28,
        height: 28,
        borderRadius: 4,
      },
      attachmentName: {
        color: theme.colors.foregroundMuted,
        fontSize: 11.5,
        flexShrink: 1,
        minWidth: 0,
      },
      modelChip: {
        flexShrink: 1,
        minWidth: 0,
        maxWidth: 200,
      },
      modelChipText: {
        color: theme.colors.foregroundMuted,
        fontSize: 11,
        flexShrink: 1,
        minWidth: 0,
      },
      thinkingChip: {
        flexShrink: 1,
        minWidth: 0,
        maxWidth: 160,
      },
      thinkingChipText: {
        color: theme.colors.foregroundMuted,
        fontSize: 11,
        flexShrink: 1,
        minWidth: 0,
      },
      controlChip: {
        flexShrink: 1,
        minWidth: 0,
        maxWidth: 180,
      },
      composerAction: {
        flexShrink: 0,
      },
      primaryButton: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: theme.colors.accent,
        alignItems: "center" as const,
        justifyContent: "center" as const,
      },
      stopButton: {
        width: 34,
        height: 34,
        borderRadius: 17,
        borderWidth: 1,
        borderColor: theme.colors.statusDanger,
        alignItems: "center" as const,
        justifyContent: "center" as const,
      },
      modalRow: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 11,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      },
      backToBottom: {
        position: "absolute" as const,
        alignSelf: "center" as const,
        bottom: 28,
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
        alignItems: "center" as const,
        justifyContent: "center" as const,
        shadowColor: "#000",
        shadowOpacity: 0.22,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 6,
      },
      floatingPillRow: {
        position: "absolute" as const,
        left: compact ? 10 : 12,
        bottom: "100%" as const,
        marginBottom: 14,
        zIndex: 60,
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 6,
      },
      floatingPill: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface0,
        paddingHorizontal: 10,
        paddingVertical: 6,
        shadowColor: "#000",
        shadowOpacity: 0.18,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 5,
      },
    }),
    [theme, compact],
  );

  const statusMetaOf = (status: ThreadRuntimeStatus): { color: string; label: string } => {
    switch (status) {
      case "running":
        return { color: theme.colors.accent, label: t.statusRunning };
      case "idle":
        return { color: theme.colors.statusSuccess, label: t.statusIdle };
      case "initializing":
        return { color: theme.colors.statusWarning, label: t.statusInitializing };
      case "error":
        return { color: theme.colors.statusDanger, label: t.statusError };
      default:
        return { color: theme.colors.foregroundMuted, label: t.statusStopped };
    }
  };

  const connectionMeta = useMemo(() => {
    switch (connection) {
      case "live":
        return { color: theme.colors.statusSuccess, label: t.connLive };
      case "restored":
        return { color: theme.colors.statusWarning, label: t.connRestored };
      case "error":
        return { color: theme.colors.statusDanger, label: t.connError };
      default:
        return { color: theme.colors.foregroundMuted, label: t.connConnecting };
    }
  }, [connection, theme, t]);

  const tabThreads = useMemo(() => {
    const max = compact || headerWidth < 500 ? 1 : 2;
    // tab 行只展示 open 线程；已归档（stopped）的从「更多会话」进
    const open = threads.filter((thread) => thread.state === "open");
    const head = open.slice(0, max);
    if (selected && selected.state === "open" && !head.some((thread) => thread.id === selected.id)) {
      return [...open.slice(0, max - 1), selected];
    }
    return head;
  }, [threads, selected, compact, headerWidth]);
  const showHeaderActions = headerWidth >= 560;
  useEffect(() => {
    if (showHeaderActions) setHeaderMenuOpen(false);
  }, [showHeaderActions]);

  /** 重名线程自动加 #1/#2 后缀，避免无法区分。 */
  const titleSuffixes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const thread of threads) {
      const base = stripThreadPrefix(thread.title);
      counts.set(base, (counts.get(base) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    const suffixes = new Map<string, string>();
    for (const thread of threads) {
      const base = stripThreadPrefix(thread.title);
      if ((counts.get(base) ?? 0) > 1) {
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        suffixes.set(thread.id, `#${n}`);
      }
    }
    return suffixes;
  }, [threads]);

  const displayTitle = useCallback(
    (thread: ThreadView) => {
      const base = stripThreadPrefix(thread.title);
      const suffix = titleSuffixes.get(thread.id);
      return suffix ? `${base} ${suffix}` : base;
    },
    [titleSuffixes],
  );


  const filteredThreads = useMemo(() => {
    const query = threadQuery.trim().toLowerCase();
    if (!query) return threads;
    return threads.filter(
      (thread) =>
        thread.title.toLowerCase().includes(query) || thread.id.toLowerCase().includes(query),
    );
  }, [threads, threadQuery]);

  const effectivePickerProvider = providerLocked ? lockedProvider : pickerProvider;
  const pickerModels = useMemo(
    () => providerCatalog.find((entry) => entry.id === effectivePickerProvider)?.models ?? [],
    [providerCatalog, effectivePickerProvider],
  );

  const filteredModels = useMemo(() => {
    const query = modelQuery.trim().toLowerCase();
    if (!query) return pickerModels;
    return pickerModels.filter(
      (model) => model.label.toLowerCase().includes(query) || model.id.toLowerCase().includes(query),
    );
  }, [pickerModels, modelQuery]);

  const currentModelLabel =
    modelOverride ?? selected?.model ?? mainAgent?.model ?? t.followMain;
  const showRunControlsInline = composerRowWidth >= 520;

  const openModelPicker = useCallback(async () => {
    await loadModelConfigs();
    const preferred =
      (providerLocked ? lockedProvider : null) ??
      overrideSplit?.provider ??
      selected?.provider ??
      mainAgent?.provider ??
      providerCatalog[0]?.id ??
      null;
    setPickerProvider(preferred);
    setModelModalOpen(true);
  }, [
    loadModelConfigs,
    mainAgent?.provider,
    overrideSplit?.provider,
    providerCatalog,
    providerLocked,
    lockedProvider,
    selected?.provider,
  ]);

  const applyModelSelection = useCallback(
    (provider: string, model: string, matchesMain: boolean) => {
      setModelOverride(`${provider}/${model}`);
      const modelOption = providerCatalog
        .find((entry) => entry.id === provider)
        ?.models.find((entry) => entry.id === model);
      const key = modelConfigKey(provider, model);
      const saved = rememberModelConfig && key ? rememberedModelConfigs[key] : undefined;
      const restored = resolveRememberedModelConfig(
        saved,
        modelOption?.thinkingOptions ?? [],
        matchesMain,
      );
      restoredModelKeyRef.current = restored && key ? key : null;
      if (restored) {
        const nextFeatureValues =
          key === targetKey && controlsReady
            ? sanitizeFeatureValues(restored.featureValues, featureCatalog)
            : restored.featureValues;
        setThinkingChoice(restored.thinkingChoice);
        setSelectedModeId(restored.modeId);
        setFeatureValues({ ...nextFeatureValues });
        setModeTouched(true);
        setFeaturesTouched(true);
        toast.show(t.modelConfigRestored, { variant: "info" });
      } else {
        setThinkingChoice(thinkingChoiceForModelTarget(matchesMain));
        setSelectedModeId(
          matchesMain ? mainRuntime?.modeId ?? mainAgent?.currentModeId ?? null : null,
        );
        setFeatureValues(matchesMain ? mainRuntime?.featureValues ?? {} : {});
        setModeTouched(false);
        setFeaturesTouched(false);
      }
      setModelModalOpen(false);
    },
    [
      providerCatalog,
      rememberModelConfig,
      rememberedModelConfigs,
      mainRuntime,
      mainAgent?.currentModeId,
      targetKey,
      controlsReady,
      featureCatalog,
      toast,
      t,
    ],
  );

  /* ---------------- 渲染 ---------------- */

  const sendDisabled = (!input.trim() && pendingAttachments.length === 0) || sending;

  return (
      <View
        ref={rootRef}
        style={[styles.root, keyboardInset > 0 ? { marginBottom: keyboardInset } : null]}
      >
      {headerMenuOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.close}
          onPress={() => setHeaderMenuOpen(false)}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 150 }}
        />
      ) : null}
      {/* Header */}
      <View style={styles.header}>
        <View
          style={styles.headerRow}
          onLayout={(event) => setHeaderWidth(event.nativeEvent.layout.width)}
        >
          {threads.length === 0 ? (
            <Text numberOfLines={1} style={styles.muted}>{t.noThreads}</Text>
          ) : (
            tabThreads.map((thread) => {
              const active = thread.id === selectedId;
              const meta = statusMetaOf(statusOf(thread));
              return (
                <Pressable
                  key={thread.id}
                  accessibilityRole="button"
                  accessibilityLabel={displayTitle(thread)}
                  style={[
                    styles.tab,
                    active ? { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 } : null,
                  ]}
                  onPress={() => setSelectedId(thread.id)}
                >
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: meta.color }} />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: active ? theme.colors.accent : theme.colors.foregroundMuted,
                      fontSize: compact ? 11.5 : 12,
                      maxWidth: compact ? 96 : 110,
                    }}
                  >
                    {displayTitle(thread)}
                  </Text>
                  <TooltipIconButton
                    theme={theme}
                    label={t.closeTab}
                    icon="X"
                    iconSize={11}
                    iconColor={theme.colors.foregroundMuted}
                    style={{ padding: 2 }}
                    placement="bottom"
                    align="center"
                    onPress={() => void archiveSelected(thread.id)}
                  />
                </Pressable>
              );
            })
          )}
          <TooltipIconButton
            theme={theme}
            label={t.a11yNewThread}
            icon="Plus"
            iconSize={13}
            style={styles.iconButton}
            placement="bottom"
            align="left"
            onPress={() => {
              setSelectedId(null);
              setInput("");
            }}
          />
          <View style={{ flex: 1, minWidth: 8 }} />
          {connection !== "live" ? (
            <View
              accessibilityLabel={connectionMeta.label}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: connectionMeta.color }} />
              {!compact && showHeaderActions ? <Text style={styles.muted}>{connectionMeta.label}</Text> : null}
            </View>
          ) : null}
          {showHeaderActions ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.moreSessions}
                hitSlop={8}
                style={styles.tab}
                onPress={() => {
                  setThreadMenuId(null);
                  setThreadModalOpen(true);
                }}
              >
                <Icon name="List" size={12} color={theme.colors.foregroundMuted} />
                <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: compact ? 11.5 : 12 }}>
                  {compact ? t.moreSessionsShort : t.moreSessions}
                </Text>
              </Pressable>
              {selected ? (
                <TooltipIconButton
                  theme={theme}
                  label={t.openTab}
                  icon="ExternalLink"
                  iconSize={13}
                  style={styles.iconButton}
                  placement="bottom"
                  align="right"
                  onPress={() => navigation?.openAgent({ agentId: selected.agentId })}
                />
              ) : null}
              <TooltipIconButton
                theme={theme}
                label={t.settings}
                icon="Settings"
                iconSize={13}
                style={styles.iconButton}
                placement="bottom"
                align="right"
                onPress={openPluginSettings}
              />
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={t.feedbackIssue}
                hitSlop={8}
                onPress={openFeedback}
                style={{ paddingHorizontal: 6, paddingVertical: 6 }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: compact ? 11 : 11.5,
                    textDecorationLine: "underline",
                  }}
                >
                  {compact ? t.feedbackShort : t.feedbackIssue}
                </Text>
              </Pressable>
            </>
          ) : (
            <View style={{ position: "relative" }}>
              <TooltipIconButton
                theme={theme}
                label={t.moreActions}
                icon="Ellipsis"
                iconSize={15}
                style={styles.iconButton}
                expanded={headerMenuOpen}
                placement="bottom"
                align="right"
                onPress={() => setHeaderMenuOpen((value) => !value)}
              />
              {headerMenuOpen ? (
                <View accessibilityRole="menu" style={styles.headerMenu}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.headerMenuItem}
                    onPress={() => {
                      setHeaderMenuOpen(false);
                      setThreadMenuId(null);
                      setThreadModalOpen(true);
                    }}
                  >
                    <Icon name="List" size={13} color={theme.colors.foregroundMuted} />
                    <Text style={styles.headerMenuItemText}>{t.moreSessions}</Text>
                  </Pressable>
                  {selected ? (
                    <Pressable
                      accessibilityRole="button"
                      style={styles.headerMenuItem}
                      onPress={() => {
                        setHeaderMenuOpen(false);
                        navigation?.openAgent({ agentId: selected.agentId });
                      }}
                    >
                      <Icon name="ExternalLink" size={13} color={theme.colors.foregroundMuted} />
                      <Text style={styles.headerMenuItemText}>{t.openTab}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    style={styles.headerMenuItem}
                    onPress={() => {
                      setHeaderMenuOpen(false);
                      openPluginSettings();
                    }}
                  >
                    <Icon name="Settings" size={13} color={theme.colors.foregroundMuted} />
                    <Text style={styles.headerMenuItemText}>{t.settings}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="link"
                    style={styles.headerMenuItem}
                    onPress={() => {
                      setHeaderMenuOpen(false);
                      openFeedback();
                    }}
                  >
                    <Icon name="MessageSquare" size={13} color={theme.colors.foregroundMuted} />
                    <Text style={styles.headerMenuItemText}>{t.feedbackIssue}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          )}
        </View>
        {updateInfo && !updateDismissed ? (
          <View
            style={{
              marginTop: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.accent,
              backgroundColor: theme.colors.surface2,
              paddingHorizontal: 10,
              paddingVertical: 8,
              gap: 4,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
              {t.updateBannerTitle}
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
              {t.updateBannerBody(
                PLUGIN_VERSION,
                updateInfo.latest,
                updateInfo.requiredPaseo ?? "?",
              )}
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10.5, fontFamily: "Menlo" }}>
              paseo plugin update paseo-bytheway
            </Text>
            <Pressable
              accessibilityRole="button"
              style={{ alignSelf: "flex-end" }}
              onPress={() => setUpdateDismissed(true)}
            >
              <Text style={{ color: theme.colors.accent, fontSize: 11 }}>{t.updateBannerDismiss}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Transcript */}
      <View style={styles.transcript}>
        {!selected ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 6 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: 13.5, fontWeight: "600" }}>
              {t.emptyTitle}
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, textAlign: "center" }}>
              {t.emptyBody}
            </Text>
          </View>
        ) : selected.state !== "open" ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{t.stoppedThread(selected.stateReason ?? t.statusStopped)}</Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
              {t.stoppedThreadHint}
            </Text>
          </View>
        ) : AgentChatView ? (
          <View style={{ flex: 1, minHeight: 0 }}>
            <AgentChatView
              key={selected.agentId}
              agentId={selected.agentId}
              hostId={host.id}
            />
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <FlatList<(typeof items)[number]>
              ref={listRef as never}
              style={styles.transcript}
              contentContainerStyle={styles.transcriptContent}
              data={items}
              keyExtractor={(item) => item.key}
              renderItem={({ item }) => {
                if (item.kind !== "assistant") {
                  return (
                    <LiveItemView
                      item={item}
                      theme={theme}
                      compact={compact}
                      threadId={selected?.id ?? null}
                    />
                  );
                }
                const isFinal =
                  item.turnId != null && finalAssistantKeys.get(item.turnId) === item.key;
                const isCurrent = item.turnId != null && item.turnId === turn.turnId;
                const durationMs =
                  isCurrent &&
                  turn.status === "completed" &&
                  turn.startedAt != null &&
                  turn.finishedAt != null
                    ? turn.finishedAt - turn.startedAt
                    : null;
                return (
                  <View>
                    <LiveItemView
                      item={item}
                      theme={theme}
                      compact={compact}
                      threadId={selected?.id ?? null}
                    />
                    {isFinal ? (
                      <AssistantMessageFooter
                        text={item.text}
                        usage={isCurrent && turn.status === "completed" ? turn.usage : null}
                        durationMs={durationMs}
                        theme={theme}
                        compact={compact}
                      />
                    ) : null}
                  </View>
                );
              }}
              onLayout={(event) => {
                viewportHeightRef.current = event.nativeEvent.layout.height;
                if (followRef.current) scrollToBottom(false);
              }}
              onScroll={onScroll}
              scrollEventThrottle={100}
              onContentSizeChange={(_width, height) => {
                contentHeightRef.current = height;
                if (followRef.current) scrollToBottom(false);
              }}
              ListFooterComponent={
                <View style={{ paddingTop: 6, paddingBottom: 40, gap: 6 }}>
                  <TurnStatusLine turn={turn} agentRunning={agentRunning} theme={theme} compact={compact} />
                </View>
              }
              ListEmptyComponent={
                <View style={{ paddingTop: 32, gap: 6, alignItems: "center" }}>
                  {agentRunning ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.accent }} />
                      <Text style={styles.muted}>{t.thinking}</Text>
                    </View>
                  ) : (
                    <Text style={styles.muted}>{t.emptyTranscript}</Text>
                  )}
                </View>
              }
            />
            {showJump ? (
              <TooltipIconButton
                theme={theme}
                label={t.jumpToBottom}
                icon="ChevronDown"
                iconSize={18}
                containerStyle={[
                  styles.backToBottom,
                  selected || navigation ? { bottom: 56 } : null,
                ]}
                style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                onPress={() => {
                  followRef.current = true;
                  setShowJump(false);
                  // 瞬时跳底：平滑动画的过冲回弹会产生 y 减小帧，被滚动监听误判为用户上滚。
                  scrollToBottom(false);
                }}
              />
            ) : null}
          </View>
        )}
      </View>

      {/* Permission banner */}
      {!agentChatActive && stream.state.permissions.length > 0 && streamAgentId ? (
        <View style={{ paddingHorizontal: compact ? 10 : 12, paddingBottom: 4 }}>
          <PermissionBanner
            key={stream.state.permissions[0].id}
            permission={stream.state.permissions[0]}
            theme={theme}
            compact={compact}
            responding={responding}
            onRespond={(response) => void onRespondPermission(response)}
          />
        </View>
      ) : null}

      {/* Composer: in full host mode Paseo's AgentChat owns the composer and pills. */}
      {agentChatActive ? null : (
      <View style={styles.composer}>
        {backgroundWork.length > 0 ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 2,
            }}
          >
            <Icon name="Activity" size={11} color={theme.colors.statusWarning} />
            <Text numberOfLines={1} style={[styles.muted, { flex: 1 }]}>
              {`${t.backgroundTasks(backgroundWork.length)} · ${
                backgroundWork[0].description ??
                backgroundWork[0].command ??
                backgroundWork[0].kind
              }`}
            </Text>
            {backgroundWork.some((item) => item.canStop !== false) ? (
              <Pressable
                accessibilityRole="button"
                disabled={stoppingBackground}
                onPress={() => void stopBackgroundWork()}
                hitSlop={8}
              >
                <Text style={{ color: theme.colors.statusWarning, fontSize: 11 }}>
                  {stoppingBackground ? t.stopping : t.stop}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {selected || navigation ? (
          <View style={styles.floatingPillRow}>
            {navigation ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.backToMain}
                hitSlop={8}
                style={styles.floatingPill}
                onPress={() => navigation.openAgent({ agentId })}
              >
                <Icon name="MessagesSquare" size={12} color={theme.colors.foregroundMuted} />
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: compact ? 11 : 11.5 }}>
                  {t.backToMain}
                </Text>
              </Pressable>
            ) : null}
            {selected ? (
              <SubagentPill
                agentId={selected.agentId}
                rows={subagents.rows}
                summary={subagents.summary}
                finishedCount={subagents.finishedCount}
                theme={theme}
                compact={compact}
                onOpenRow={openSubagentRow}
                onArchivePaseo={subagents.archivePaseoSubagent}
                onDetachPaseo={subagents.detachPaseoSubagent}
                onArchiveFinished={subagents.archiveFinished}
              />
            ) : null}
          </View>
        ) : null}
        {pendingAttachments.length > 0 ? (
          <View style={styles.attachmentRow}>
            {pendingAttachments.map((item) => (
              <View key={item.id} style={styles.attachmentChip}>
                {item.previewUrl ? (
                  <Image source={{ uri: item.previewUrl }} style={styles.attachmentThumb} />
                ) : (
                  <Icon name="File" size={14} color={theme.colors.foregroundMuted} />
                )}
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.attachmentName}>
                  {item.fileName}
                </Text>
                <TooltipIconButton
                  theme={theme}
                  label={t.removeAttachment}
                  icon="X"
                  iconSize={12}
                  iconColor={theme.colors.foregroundMuted}
                  style={{ padding: 2 }}
                  align="right"
                  onPress={() => removePendingAttachment(item.id)}
                />
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.composerInputWrap}>
          <TextInput
            ref={inputRef}
            multiline
            numberOfLines={composerRows}
            textAlignVertical="top"
            style={styles.composerInput}
            placeholder={selected && selected.state === "open" ? t.inputPlaceholderContinue : t.inputPlaceholderNew}
            placeholderTextColor={theme.colors.foregroundMuted}
            value={input}
            onChangeText={setInput}
            onKeyPress={Platform.OS === "web" ? onComposerKeyPress : undefined}
          />
          <View
            style={styles.composerRow}
            onLayout={(event) => setComposerRowWidth(event.nativeEvent.layout.width)}
          >
          {attachmentsSupported() ? (
            <TooltipIconButton
              theme={theme}
              label={t.attach}
              icon="Paperclip"
              iconSize={11}
              iconColor={theme.colors.foregroundMuted}
              style={[styles.composerChip, styles.composerAction]}
              align="left"
              onPress={attachFiles}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.modelsSheet}
            style={[
              styles.composerChip,
              styles.modelChip,
              !showRunControlsInline ? { maxWidth: compact ? 132 : 180 } : null,
            ]}
            onPress={() => {
              if (showRunControlsInline) {
                void openModelPicker();
              } else {
                setRunSettingsOpen(true);
              }
            }}
          >
            {targetProvider ? <ProviderIcon provider={targetProvider} size={12} /> : null}
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.modelChipText}>
              {currentModelLabel}
            </Text>
            <Icon name="ChevronDown" size={10} color={theme.colors.foregroundMuted} />
          </Pressable>
          {showRunControlsInline && targetThinkingOptions.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.thinkingLabel}
              style={[styles.composerChip, styles.thinkingChip]}
              onPress={() => setThinkingModalOpen(true)}
            >
              <Text numberOfLines={1} ellipsizeMode="tail" style={styles.thinkingChipText}>
                {`${t.thinkingLabel}: ${thinkingChipLabel}`}
              </Text>
              <Icon name="ChevronDown" size={10} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
          {showRunControlsInline && controlsReady && modeCatalog.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.modeLabel}
              style={[styles.composerChip, styles.controlChip]}
              onPress={() => setModeModalOpen(true)}
            >
              <Text numberOfLines={1} ellipsizeMode="tail" style={styles.thinkingChipText}>
                {`${t.modeLabel}: ${currentModeLabel}`}
              </Text>
              <Icon name="ChevronDown" size={10} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
          {showRunControlsInline && controlsReady
            ? featureCatalog.map((feature) => {
                const value = featureValues[feature.id] ?? feature.value;
                if (feature.type === "toggle") {
                  const active = Boolean(value);
                  return (
                    <Pressable
                      key={feature.id}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: active }}
                      accessibilityLabel={feature.label}
                      style={styles.composerChip}
                      onPress={() => {
                        setFeaturesTouched(true);
                        setFeatureValues((current) => ({ ...current, [feature.id]: !active }));
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          color: active ? theme.colors.accent : theme.colors.foregroundMuted,
                          fontSize: 11,
                        }}
                      >
                        {feature.label}
                      </Text>
                    </Pressable>
                  );
                }
                const option = feature.options.find((candidate) => candidate.id === value);
                return (
                  <Pressable
                    key={feature.id}
                    accessibilityRole="button"
                    accessibilityLabel={feature.label}
                    style={[styles.composerChip, styles.controlChip]}
                    onPress={() => setFeatureModalId(feature.id)}
                  >
                    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.thinkingChipText}>
                      {`${feature.label}: ${option?.label ?? String(value ?? t.providerDefault)}`}
                    </Text>
                    <Icon name="ChevronDown" size={10} color={theme.colors.foregroundMuted} />
                  </Pressable>
                );
              })
            : null}
          <View style={{ flex: 1, minWidth: 4 }} />
          {running && streamAgentId ? (
            <TooltipIconButton
              theme={theme}
              label={t.stop}
              icon="Square"
              iconSize={11}
              iconColor={theme.colors.statusDanger}
              style={[styles.stopButton, styles.composerAction, stopping ? { opacity: 0.5 } : null]}
              onPress={() => void stop()}
              disabled={stopping}
              align="right"
            />
          ) : (
            <TooltipIconButton
              theme={theme}
              label={t.send}
              icon="ArrowUp"
              iconSize={18}
              iconColor={theme.colors.accentForeground}
              style={[
                styles.primaryButton,
                styles.composerAction,
                (sendDisabled || selected?.state === "stopped") && { opacity: 0.5 },
              ]}
              onPress={() => void send()}
              disabled={sendDisabled}
              align="right"
            />
          )}
        </View>
        </View>
        <View style={{ gap: 2 }}>
          {hintText ? <Text style={styles.muted}>{hintText}</Text> : null}
          {sendError ? <Text style={{ color: theme.colors.statusDanger, fontSize: 11 }}>{localizeServerMessage(sendError, locale)}</Text> : null}
          {stopHint ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: theme.colors.statusWarning, fontSize: 11, flex: 1 }}>{localizeServerMessage(stopHint, locale)}</Text>
              {selected ? (
                <Pressable accessibilityRole="button" onPress={() => navigation?.openAgent({ agentId: selected.agentId })}>
                  <Text style={{ color: theme.colors.accent, fontSize: 11 }}>{t.openTab}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
      )}

      {/* 附件图片预览浮层 */}
      <OverlaySheet
        open={previewImage !== null}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.title ?? ""}
        theme={theme}
      >
        {previewImage ? (
          <Image
            source={{ uri: previewImage.uri }}
            style={{ width: "100%", height: 340 }}
            resizeMode="contain"
          />
        ) : null}
      </OverlaySheet>

      {/* 线程选择弹层 */}
      <OverlaySheet
        open={threadModalOpen}
        onClose={() => {
          setThreadModalOpen(false);
          setThreadMenuId(null);
        }}
        title={t.threadsSheet}
        theme={theme}
      >
        <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
          <TextInput
            style={[styles.input, { minHeight: 36, maxHeight: 36 }]}
            placeholder={t.searchThreads}
            placeholderTextColor={theme.colors.foregroundMuted}
            value={threadQuery}
            onChangeText={setThreadQuery}
          />
          {filteredThreads.map((thread) => {
            const current = thread.id === selectedId;
            const openMenu = threadMenuId === thread.id;
            return (
              <View
                key={thread.id}
                style={[
                  styles.modalRow,
                  { flexDirection: "column", alignItems: "stretch", gap: 6 },
                  current
                    ? { backgroundColor: theme.colors.surface2, borderLeftWidth: 2, borderLeftColor: theme.colors.accent }
                    : null,
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setSelectedId(thread.id);
                      setThreadModalOpen(false);
                      setThreadMenuId(null);
                    }}
                    style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}
                  >
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: statusMetaOf(statusOf(thread)).color,
                      }}
                    />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                        {thread.pinned ? "📌 " : ""}
                        {displayTitle(thread)}
                      </Text>
                      <Text numberOfLines={1} style={styles.muted}>
                        {thread.modeId ?? t.providerDefault} · {statusMetaOf(statusOf(thread)).label}
                        {thread.model ? ` · ${thread.model}` : ""}
                      </Text>
                    </View>
                  </Pressable>
                  {current ? (
                    <View
                      style={{
                        borderRadius: 999,
                        backgroundColor: theme.colors.surface2,
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                      }}
                    >
                      <Text style={{ color: theme.colors.accent, fontSize: 10.5 }}>{t.currentBadge}</Text>
                    </View>
                  ) : null}
                  <TooltipIconButton
                    theme={theme}
                    label={`${t.a11yThreadActions} ${displayTitle(thread)}`}
                    icon="Ellipsis"
                    iconSize={15}
                    iconColor={theme.colors.foregroundMuted}
                    style={{ padding: 4 }}
                    align="right"
                    onPress={() => setThreadMenuId(openMenu ? null : thread.id)}
                  />
                </View>
                {openMenu ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingLeft: 14 }}>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.chip}
                      onPress={() => {
                        setThreadMenuId(null);
                        void (async () => {
                          try {
                            await copyText(thread.agentId);
                            toast.show(t.copied, { variant: "success" });
                          } catch {
                            toast.error(t.copyFailed);
                          }
                        })();
                      }}
                    >
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{t.copyId}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.chip}
                      onPress={() => {
                        setThreadMenuId(null);
                        setRenameTarget(thread);
                        setRenameText(stripThreadPrefix(thread.title));
                      }}
                    >
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{t.rename}</Text>
                    </Pressable>
                    {thread.state === "open" ? (
                      <Pressable
                        accessibilityRole="button"
                        style={[styles.chip, { borderColor: theme.colors.statusDanger }]}
                        onPress={() => {
                          setThreadMenuId(null);
                          void archiveSelected(thread.id);
                        }}
                      >
                        <Text style={{ color: theme.colors.statusDanger, fontSize: 11.5 }}>{t.archive}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
          {filteredThreads.length === 0 ? <Text style={styles.muted}>{t.noThreadMatches}</Text> : null}
        </ScrollView>
      </OverlaySheet>

      {/* 模型选择弹层 */}
      <OverlaySheet open={modelModalOpen} onClose={() => setModelModalOpen(false)} title={t.modelsSheet} theme={theme}>
        <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
          <TextInput
            style={[styles.input, { minHeight: 36, maxHeight: 36 }]}
            placeholder={t.searchModels}
            placeholderTextColor={theme.colors.foregroundMuted}
            value={modelQuery}
            onChangeText={setModelQuery}
          />
          {providerLocked ? (
            <Text style={styles.muted}>
              {t.providerLocked(
                providerCatalog.find((entry) => entry.id === lockedProvider)?.label ?? lockedProvider ?? "",
              )}
            </Text>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {providerCatalog.map((entry) => {
                const active = entry.id === pickerProvider;
                return (
                  <Pressable
                    key={entry.id}
                    accessibilityRole="button"
                    style={[styles.chip, active ? { borderColor: theme.colors.accent } : null]}
                    onPress={() => setPickerProvider(entry.id)}
                  >
                    <ProviderIcon provider={entry.id} size={12} />
                    <Text style={{ color: active ? theme.colors.accent : theme.colors.foregroundMuted, fontSize: 11 }}>
                      {entry.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <Text style={styles.muted}>{t.modelsSheetHint}</Text>
          {rememberModelConfig ? (
            <Text style={styles.muted}>{t.modelConfigSheetHint}</Text>
          ) : null}
          {!providerLocked ? (
            <Pressable
              accessibilityRole="button"
              style={styles.modalRow}
              onPress={() => {
                setModelOverride(null);
                restoredModelKeyRef.current = null;
                setThinkingChoice(thinkingChoiceForModelTarget(true));
                setSelectedModeId(mainRuntime?.modeId ?? mainAgent?.currentModeId ?? null);
                setFeatureValues(mainRuntime?.featureValues ?? {});
                setModeTouched(false);
                setFeaturesTouched(false);
                setModelModalOpen(false);
              }}
            >
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                {t.followMain}
                {mainAgent?.model ? `（${mainAgent.model}）` : ""}
              </Text>
            </Pressable>
          ) : null}
          {filteredModels.map((model) => {
            const key = effectivePickerProvider
              ? modelConfigKey(effectivePickerProvider, model.id)
              : null;
            const remembered = rememberModelConfig && key
              ? rememberedModelConfigs[key]
              : undefined;
            return (
              <Pressable
                key={model.id}
                accessibilityRole="button"
                style={styles.modalRow}
                onPress={() => {
                  if (!effectivePickerProvider) return;
                  const matchesMain =
                    effectivePickerProvider === mainAgent?.provider &&
                    model.id === (mainAgent?.model ?? "");
                  // 统一存 "provider/model"：provider 恒为第一段，兼容含 "/" 的模型 id
                  applyModelSelection(effectivePickerProvider, model.id, matchesMain);
                }}
              >
                <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {effectivePickerProvider ? (
                    <ProviderIcon provider={effectivePickerProvider} size={12} />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foreground, fontSize: 12.5, flexShrink: 1 }}
                  >
                    {model.label}
                  </Text>
                  {remembered ? (
                    <Text style={{ color: theme.colors.accent, fontSize: 10 }}>
                      {t.modelConfigRemembered}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          {filteredModels.length === 0 ? <Text style={styles.muted}>{t.noModels}</Text> : null}
        </ScrollView>
      </OverlaySheet>

      {/* 窄屏：模型 + 运行设置合并弹层 */}
      <OverlaySheet
        open={runSettingsOpen}
        onClose={() => setRunSettingsOpen(false)}
        title={t.modelAndRunSettings}
        theme={theme}
      >
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 4 }}>
          <Text style={[styles.muted, { paddingHorizontal: 12, paddingBottom: 6 }]}>
            {t.modelAndRunSettingsHint}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.modalRow}
            onPress={() => {
              setRunSettingsOpen(false);
              void openModelPicker();
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                {t.model}
              </Text>
              <Text numberOfLines={1} style={styles.muted}>{currentModelLabel}</Text>
            </View>
            <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
          </Pressable>
          {targetThinkingOptions.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              style={styles.modalRow}
              onPress={() => {
                setRunSettingsOpen(false);
                setThinkingModalOpen(true);
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                  {t.thinkingLabel}
                </Text>
                <Text style={styles.muted}>{thinkingChipLabel}</Text>
              </View>
              <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
          {controlsReady && modeCatalog.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              style={styles.modalRow}
              onPress={() => {
                setRunSettingsOpen(false);
                setModeModalOpen(true);
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                  {t.modeLabel}
                </Text>
                <Text style={styles.muted}>{currentModeLabel}</Text>
              </View>
              <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
          {controlsReady
            ? featureCatalog.map((feature) => {
                const value = featureValues[feature.id] ?? feature.value;
                if (feature.type === "toggle") {
                  const active = Boolean(value);
                  return (
                    <Pressable
                      key={feature.id}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: active }}
                      style={styles.modalRow}
                      onPress={() => {
                        setFeaturesTouched(true);
                        setFeatureValues((current) => ({ ...current, [feature.id]: !active }));
                      }}
                    >
                      <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>
                        {feature.label}
                      </Text>
                      <Text
                        style={{
                          color: active ? theme.colors.accent : theme.colors.foregroundMuted,
                          fontSize: 12,
                          fontWeight: "600",
                        }}
                      >
                        {active ? t.featureOn : t.featureOff}
                      </Text>
                    </Pressable>
                  );
                }
                const option = feature.options.find((candidate) => candidate.id === value);
                return (
                  <Pressable
                    key={feature.id}
                    accessibilityRole="button"
                    style={styles.modalRow}
                    onPress={() => {
                      setRunSettingsOpen(false);
                      setFeatureModalId(feature.id);
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                        {feature.label}
                      </Text>
                      <Text style={styles.muted}>
                        {option?.label ?? String(value ?? t.providerDefault)}
                      </Text>
                    </View>
                    <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
                  </Pressable>
                );
              })
            : null}
        </ScrollView>
      </OverlaySheet>

      {/* 思考模式弹层 */}
      <OverlaySheet
        open={thinkingModalOpen}
        onClose={() => setThinkingModalOpen(false)}
        title={t.thinkingSheet}
        theme={theme}
      >
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 4 }}>
          <Text style={[styles.muted, { paddingHorizontal: 12, paddingBottom: 6 }]}>{t.thinkingSheetHint}</Text>
          {targetMatchesMain ? (
            <Pressable
              accessibilityRole="button"
              style={styles.modalRow}
              onPress={() => {
                setThinkingChoice({ mode: "follow" });
                setThinkingModalOpen(false);
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                  {t.followMain}
                  {mainThinkingLabel ? `（${mainThinkingLabel}）` : ""}
                </Text>
                <Text style={styles.muted}>{t.thinkingFollowHint}</Text>
              </View>
              {thinkingChoice.mode === "follow" ? (
                <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
              ) : null}
            </Pressable>
          ) : null}
          {!targetMatchesMain ? (
            <Pressable
              accessibilityRole="button"
              style={styles.modalRow}
              onPress={() => {
                setThinkingChoice({ mode: "option", id: null });
                setThinkingModalOpen(false);
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{t.thinkingDefault}</Text>
                <Text style={styles.muted}>{t.thinkingDefaultHint}</Text>
              </View>
              {thinkingChoice.mode === "option" && thinkingChoice.id === null ? (
                <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
              ) : null}
            </Pressable>
          ) : null}
          {targetThinkingOptions.map((option) => {
            const active = thinkingChoice.mode === "option" && thinkingChoice.id === option.id;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                style={styles.modalRow}
                onPress={() => {
                  setThinkingChoice({ mode: "option", id: option.id });
                  setThinkingModalOpen(false);
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{option.label}</Text>
                  {option.description ? <Text style={styles.muted}>{option.description}</Text> : null}
                </View>
                {active ? <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </OverlaySheet>

      {/* Provider mode 弹层 */}
      <OverlaySheet
        open={modeModalOpen}
        onClose={() => setModeModalOpen(false)}
        title={t.modeSheet}
        theme={theme}
      >
        <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 4 }}>
          <Text style={[styles.muted, { paddingHorizontal: 12, paddingBottom: 6 }]}>
            {t.modeSheetHint}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.modalRow}
            onPress={() => {
              setSelectedModeId(null);
              setModeModalOpen(false);
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>
              {t.providerDefault}
            </Text>
            {selectedModeId === null ? (
              <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
            ) : null}
          </Pressable>
          {modeCatalog.map((mode) => (
            <Pressable
              key={mode.id}
              accessibilityRole="button"
              style={styles.modalRow}
              onPress={() => {
                setSelectedModeId(mode.id);
                setModeTouched(true);
                setModeModalOpen(false);
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{mode.label}</Text>
                {mode.description ? <Text style={styles.muted}>{mode.description}</Text> : null}
              </View>
              {selectedModeId === mode.id ? (
                <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
      </OverlaySheet>

      {/* Feature select 弹层 */}
      <OverlaySheet
        open={featureModalId !== null}
        onClose={() => setFeatureModalId(null)}
        title={featureModal?.label ?? t.providerDefault}
        theme={theme}
      >
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 4 }}>
          {featureModal?.description ? (
            <Text style={[styles.muted, { paddingHorizontal: 12, paddingBottom: 6 }]}>
              {featureModal.description}
            </Text>
          ) : null}
          {featureModal?.type === "select"
            ? featureModal.options.map((option) => {
                const current = featureValues[featureModal.id] ?? featureModal.value;
                return (
                  <Pressable
                    key={option.id}
                    accessibilityRole="button"
                    style={styles.modalRow}
                    onPress={() => {
                      setFeaturesTouched(true);
                      setFeatureValues((values) => ({ ...values, [featureModal.id]: option.id }));
                      setFeatureModalId(null);
                    }}
                  >
                    <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>
                      {option.label}
                    </Text>
                    {current === option.id ? (
                      <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
                    ) : null}
                  </Pressable>
                );
              })
            : null}
        </ScrollView>
      </OverlaySheet>

      {/* 重命名浮层 */}
      <OverlaySheet
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title={t.renameSheet}
        theme={theme}
      >
        <View style={{ gap: 10 }}>
          <TextInput
            style={[styles.input, { minHeight: 34, maxHeight: 34 }]}
            value={renameText}
            onChangeText={setRenameText}
            placeholder={t.threadNamePlaceholder}
            placeholderTextColor={theme.colors.foregroundMuted}
          />
          <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
            <Pressable accessibilityRole="button" style={styles.chip} onPress={() => setRenameTarget(null)}>
              <Text style={styles.muted}>{t.cancel}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => void saveRename()}>
              <Text style={{ color: theme.colors.accentForeground, fontSize: 12, fontWeight: "600" }}>{t.save}</Text>
            </Pressable>
          </View>
        </View>
      </OverlaySheet>
      </View>
  );
}

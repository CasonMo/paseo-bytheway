import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { usePaseo, useRpc, useSettings } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Image, Platform, Pressable, Text, View, type LayoutRectangle } from "react-native";
import {
  threadsArchive,
  threadsAsk,
  threadsCancel,
  threadsPin,
  threadsQueue,
  threadsQueueList,
  threadsQueuePromote,
  threadsQueueRemove,
  threadsRebuild,
  threadsRename,
  updateCheck,
  type ThreadView,
} from "../shared/contracts";
import { PLUGIN_VERSION } from "../shared/meta";
import { sidekickSettings } from "../shared/settings";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_COUNT,
  MAX_TOTAL_ATTACHMENT_BYTES,
} from "../shared/attachments";
import { AgentChat, Icon, openExternalUrl, ProviderIcon, ScrollView, TextInput, useToast } from "./host-ui";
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
import { localizeServerMessage, useLocale, useT } from "./i18n";
import { messageOf } from "./errors";
import { resolveKeyboardStyles } from "./keyboard-inset";
import { useKeyboardInset } from "./use-keyboard-inset";
import { SidekickSettingsScreen } from "./settings-screen";
import { SubagentPill } from "./subagents/SubagentPill";
import type { SubagentRow } from "./subagents/model";
import { useSidekickSubagents } from "./subagents/use-subagents";
import { newRequestId } from "./request-id";
import { panelStyles } from "./panel/styles";
import {
  displayThreadTitle,
  openThreadTabs,
  statusMeta,
  tabScrollOffset,
  threadTitleSuffixes,
} from "./panel/utils";
import { useThreadList } from "./panel/use-thread-list";
import { useModelControls } from "./panel/use-model-controls";
import { FeatureControl } from "./panel/feature-control";
import { buildImageEcho } from "./image-echo";
import type { ImageEchoData } from "../shared/image-echo";
import {
  FeatureSheet,
  ModeSheet,
  ModelSheet,
  ProfileSheet,
  QueueSheet,
  RenameSheet,
  RunSettingsSheet,
  ThreadsSheet,
  ThinkingSheet,
} from "./panel/sheets";
import type {
  BackgroundWorkItem,
  PendingAttachment,
  QueuedMessageItem,
} from "./panel/types";

/** 反馈入口：GitHub 新建 issue（提问题 / 提功能）。 */
const FEEDBACK_URL = "https://github.com/CasonMo/paseo-bytheway/issues/new";

/** 缩略图生成最多等 1.8s；失败或超时交给服务端用原图兜底。 */
async function imageEchoFor(attachments: readonly PendingAttachment[]): Promise<ImageEchoData | null> {
  if (!attachments.some((item) => item.kind === "image")) return null;
  try {
    return await Promise.race([
      buildImageEcho(attachments),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
    ]);
  } catch {
    return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function SidekickPanel({ theme, layout, host, agentId, navigation }: PluginAgentPanelProps) {
  const paseo = usePaseo();
  const toast = useToast();
  const compact = layout.compact;
  /** 宿主 <AgentChat>（Paseo 0.20.x+）：会话固定交给宿主渲染。 */
  const AgentChatView = typeof AgentChat === "function" ? AgentChat : null;
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const keyboardInset = useKeyboardInset(rootRef);

  const askRpc = useRpc(threadsAsk);
  const archiveRpc = useRpc(threadsArchive);
  const cancelRpc = useRpc(threadsCancel);
  const rebuildRpc = useRpc(threadsRebuild);
  const renameRpc = useRpc(threadsRename);
  const pinRpc = useRpc(threadsPin);
  const queueRpc = useRpc(threadsQueue);
  const queueListRpc = useRpc(threadsQueueList);
  const queueRemoveRpc = useRpc(threadsQueueRemove);
  const queuePromoteRpc = useRpc(threadsQueuePromote);
  const updateRpc = useRpc(updateCheck);

  const settingsState = useSettings(sidekickSettings);
  const experimentalCancel =
    settingsState.status === "ready" ? settingsState.values.experimentalCancel : true;
  const rememberModelConfig =
    settingsState.status === "ready" ? settingsState.values.rememberModelConfig : true;
  const locale = useLocale();
  const t = useT();
  const [input, setInput] = useState("");

  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{ latest: string; requiredPaseo: string | null } | null>(
    null,
  );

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

  const [draftVersion, setDraftVersion] = useState(0);
  const clearInput = useCallback(() => {
    setInput("");
    setDraftVersion((version) => version + 1);
  }, []);
  const { threads, selectedId, setSelectedId, selected, running, statusOf, refresh } =
    useThreadList(agentId, clearInput);
  const {
    mainAgent,
    providerCatalog,
    pickerProvider,
    setPickerProvider,
    providerLocked,
    lockedProvider,
    rememberedModelConfigs,
    modelOverride,
    profileId,
    profile,
    profiles,
    profilesFailed,
    profileOpen,
    openProfilePicker,
    closeProfilePicker,
    applyProfile,
    currentModelLabel,
    targetProvider,
    targetThinkingOptions,
    targetMatchesMain,
    mainThinkingLabel,
    thinkingChoice,
    thinkingChipLabel,
    currentModeLabel,
    selectedModeId,
    controlsReady,
    modeCatalog,
    featureCatalog,
    featureValues,
    featureModal,
    requestThreadMode,
    willContinue,
    thinkingRequest,
    hintText,
    sentModeId,
    sentFeatureValues,
    applyThreadConfig,
    openModelPicker,
    applyModelSelection,
    followMainModel,
    selectThinking,
    openThinking,
    selectMode,
    openMode,
    selectFeatureOption,
    openFeature,
    toggleFeature,
    modelModalOpen,
    setModelModalOpen,
    runSettingsOpen,
    setRunSettingsOpen,
    thinkingModalOpen,
    setThinkingModalOpen,
    modeModalOpen,
    setModeModalOpen,
    featureModalId,
    setFeatureModalId,
    reloadModelConfigs,
  } = useModelControls({
    agentId,
    selected,
    selectedId,
    rememberModelConfig,
    running,
    draftVersion,
    defaultProfileId: settingsState.status === "ready" ? settingsState.values.defaultProfileId : "",
    defaultModel: settingsState.status === "ready" ? settingsState.values.defaultModel : "follow",
  });

  const loadingProfiles = !profiles && !profilesFailed;
  const pendingLabel = loadingProfiles ? t.profilesLoading : t.profileUnavailable;
  const profileLabel = profile?.name ?? (profileId ? pendingLabel : t.noProfile);
  const waitingForProfile =
    !selected && (settingsState.status === "loading" || Boolean(profileId && loadingProfiles));

  const subagents = useSidekickSubagents(selected?.agentId ?? null);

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

  /* ---------------- 线程列表 UI 状态 ---------------- */

  const [headerWidth, setHeaderWidth] = useState(0);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [threadModalOpen, setThreadModalOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ThreadView | null>(null);

  /* ---------------- 输入区状态 ---------------- */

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
  const [composerRowWidth, setComposerRowWidth] = useState(0);
  const [sending, setSending] = useState(false);
  const pendingSendRef = useRef<{ key: string; id: string } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [stopHint, setStopHint] = useState<string | null>(null);
  const [backgroundWork, setBackgroundWork] = useState<BackgroundWorkItem[]>([]);
  const [stoppingBackground, setStoppingBackground] = useState(false);
  const [queuedMessages, setQueuedMessages] = useState<QueuedMessageItem[]>([]);
  const [queueSheetOpen, setQueueSheetOpen] = useState(false);
  const [queueBusyId, setQueueBusyId] = useState<string | null>(null);

  /* ---------------- 附件（仅 web） ---------------- */

  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const openPluginSettings = () => {
    inputRef.current?.blur();
    setHeaderMenuOpen(false);
    setSettingsOpen(true);
  };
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
      const current = pendingAttachmentsRef.current;
      const limitError = checkAttachmentLimits(current, read);
      if (limitError) {
        for (const item of read) {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        }
        toast.error(attachmentErrorText(limitError));
        return;
      }
      const next = [...current, ...read];
      pendingAttachmentsRef.current = next;
      setPendingAttachments(next);
    },
    [attachmentErrorText, toast],
  );

  const removePendingAttachment = useCallback(
    (id: string) => {
      const current = pendingAttachmentsRef.current;
      const target = current.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      const next = current.filter((item) => item.id !== id);
      pendingAttachmentsRef.current = next;
      setPendingAttachments(next);
    },
    [],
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
      {
        onError: () => {
          if (active) setBackgroundWork([]);
        },
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [paseo, selected?.agentId]);

  const refreshQueue = useCallback(async () => {
    if (!selected) {
      setQueuedMessages([]);
      return;
    }
    try {
      const result = await queueListRpc({ threadId: selected.id });
      setQueuedMessages(result.items);
    } catch {
      // Keep the last known queue while the daemon is briefly unavailable.
    }
  }, [queueListRpc, selected]);

  useEffect(() => {
    setQueuedMessages([]);
    void refreshQueue();
    const timer = setInterval(() => void refreshQueue(), 1500);
    return () => clearInterval(timer);
  }, [refreshQueue]);

  useEffect(() => {
    setStopHint(null);
    setSendError(null);
  }, [selectedId]);

  const showHeaderActions = headerWidth >= 560;
  useEffect(() => {
    if (showHeaderActions) setHeaderMenuOpen(false);
  }, [showHeaderActions]);

  const tabThreads = useMemo(() => openThreadTabs(threads), [threads]);
  const tabStrip = useRef<ComponentRef<typeof ScrollView>>(null);
  const tabLayouts = useRef(new Map<string, LayoutRectangle>());
  const tabOffset = useRef(0);
  const [tabStripWidth, setTabStripWidth] = useState(0);

  // 只在选中或布局变化时滚动，让用户可以自由滑到其他标签。
  const revealSelectedTab = useCallback(() => {
    const tab = selectedId && tabLayouts.current.get(selectedId);
    if (!tab || !tabStripWidth) return;
    const x = tabScrollOffset(tab, tabStripWidth, tabOffset.current);
    if (x !== tabOffset.current) tabStrip.current?.scrollTo({ x, animated: false });
  }, [selectedId, tabStripWidth]);

  useEffect(revealSelectedTab, [revealSelectedTab]);

  useEffect(() => {
    const openIds = new Set(tabThreads.map((thread) => thread.id));
    for (const id of tabLayouts.current.keys()) {
      if (!openIds.has(id)) tabLayouts.current.delete(id);
    }
  }, [tabThreads]);

  const titleSuffixes = useMemo(() => threadTitleSuffixes(threads), [threads]);
  const displayTitle = useCallback(
    (thread: ThreadView) => displayThreadTitle(thread, titleSuffixes),
    [titleSuffixes],
  );

  const sendDisabled = waitingForProfile || (!input.trim() && pendingAttachments.length === 0) || sending;
  const showRunControlsInline = composerRowWidth >= 520;
  const styles = useMemo(() => panelStyles(theme, compact), [theme, compact]);

  const send = useCallback(async (activeTurnBehavior?: "queue" | "interrupt") => {
    const question = input.trim();
    if (waitingForProfile || (!question && pendingAttachments.length === 0) || sending) return;
    if (!selected && profileId && !profile) {
      setSendError(t.profileUnavailable);
      return;
    }
    const attachments = pendingAttachments.map(({ kind, fileName, mimeType, data }) => ({
      kind,
      fileName,
      mimeType,
      data,
    }));
    const requestKey = [
      selected?.id ?? "new",
      question,
      pendingAttachments.map((item) => item.id).sort().join(","),
    ].join("\n");
    const clientRequestId =
      pendingSendRef.current?.key === requestKey
        ? pendingSendRef.current.id
        : newRequestId();
    pendingSendRef.current = { key: requestKey, id: clientRequestId };
    const imageEchoPromise = imageEchoFor(pendingAttachments);
    setSending(true);
    setSendError(null);
    try {
      await applyThreadConfig();
      const echoImages = await imageEchoPromise;
      const result =
        selected && selected.state === "stopped"
          ? await rebuildRpc({
              threadId: selected.id,
              question,
              ...(attachments.length > 0 ? { attachments } : {}),
              ...(echoImages ? { echoImages } : {}),
              ...(willContinue
                ? {}
                : {
                    model: modelOverride ?? undefined,
                    modeId: sentModeId,
                    ...(thinkingRequest !== undefined ? { thinkingOptionId: thinkingRequest } : {}),
                    ...(sentFeatureValues !== undefined ? { featureValues: sentFeatureValues } : {}),
                  }),
              clientRequestId,
            })
          : await askRpc({
              mainAgentId: agentId,
              question,
              ...(attachments.length > 0 ? { attachments } : {}),
              ...(echoImages ? { echoImages } : {}),
              mode: requestThreadMode,
              profileId,
              profileRevision: profile?.revision,
              target:
                willContinue && selected
                  ? { kind: "continue", threadId: selected.id }
                  : { kind: "new" },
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
              ...(activeTurnBehavior ? { activeTurnBehavior } : {}),
              clientRequestId,
            });
      setInput("");
      pendingSendRef.current = null;
      for (const item of pendingAttachments) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      pendingAttachmentsRef.current = [];
      setPendingAttachments([]);
      // 续聊已有 agent_update 增量更新；只有新线程/重建才需要全量刷新列表。
      if (!selected || selected.state !== "open" || ("created" in result && result.created)) {
        await refresh();
      }
      setSelectedId(result.threadId);
      void reloadModelConfigs();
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
    profileId,
    profile,
    waitingForProfile,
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
    setSelectedId,
    reloadModelConfigs,
    toast,
    t,
  ]);

  const enqueueMessage = useCallback(async () => {
    if (!selected || selected.state !== "open") {
      void send("interrupt");
      return;
    }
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
      const echoImages = await imageEchoFor(pendingAttachments);
      await queueRpc({
        threadId: selected.id,
        question,
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(echoImages ? { echoImages } : {}),
      });
      setInput("");
      for (const item of pendingAttachments) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      pendingAttachmentsRef.current = [];
      setPendingAttachments([]);
      toast.show(t.sentQueueToast, { variant: "info" });
      await refreshQueue();
    } catch (error) {
      setSendError(messageOf(error));
    } finally {
      setSending(false);
    }
  }, [
    applyThreadConfig,
    input,
    pendingAttachments,
    queueRpc,
    refreshQueue,
    selected,
    send,
    sending,
    t,
    toast,
  ]);

  // Enter 发送（运行中打断），Shift+Enter 换行，⌘/Ctrl+Enter 排队。
  const onComposerKeyPress = useCallback(
    (event: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
      const native = event.nativeEvent as typeof event.nativeEvent & {
        shiftKey?: boolean;
        metaKey?: boolean;
        ctrlKey?: boolean;
        getModifierState?: (key: string) => boolean;
        isComposing?: boolean;
        keyCode?: number;
      };
      if (native.isComposing || native.keyCode === 229) return;
      if (native.key !== "Enter") return;
      if (native.shiftKey) return;
      event.preventDefault?.();
      const queueShortcut =
        native.metaKey === true ||
        native.ctrlKey === true ||
        native.getModifierState?.("Meta") === true ||
        native.getModifierState?.("Control") === true;
      if (queueShortcut) {
        // Let the server decide from the real agent status; client `running` can lag.
        void enqueueMessage();
        return;
      }
      void send("interrupt");
    },
    [enqueueMessage, send],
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
        await refresh();
      } else {
        setStopHint(t.stopIneffective);
      }
    } catch (error) {
      setStopHint(messageOf(error));
    } finally {
      setStopping(false);
    }
  }, [selected, stopping, cancelRpc, paseo, toast, refresh, t, experimentalCancel]);

  const stopBackgroundWork = useCallback(async () => {
    if (!selected || stoppingBackground) return;
    const stoppable = backgroundWork.filter((item) => item.canStop !== false);
    if (stoppable.length === 0) return;
    setStoppingBackground(true);
    try {
      const results = await Promise.allSettled(
        stoppable.map((item) => paseo.agents.ref(selected.agentId).backgroundWork.stop(item)),
      );
      const failed = results.filter(
        (result): result is PromiseRejectedResult => result.status === "rejected",
      );
      if (failed.length > 0) {
        toast.show(t.subagentsActionFailed(messageOf(failed[0]?.reason)), { variant: "error" });
      } else {
        toast.show(t.stoppedToast, { variant: "success" });
      }
    } finally {
      setStoppingBackground(false);
    }
  }, [selected, stoppingBackground, backgroundWork, paseo, toast, t]);

  const withdrawQueued = useCallback(
    async (item: QueuedMessageItem) => {
      if (!selected || queueBusyId) return;
      setQueueBusyId(item.id);
      try {
        const result = await queueRemoveRpc({ threadId: selected.id, itemId: item.id });
        if (!result.ok) {
          toast.error(t.queueActionFailed("not_found"));
        }
        await refreshQueue();
      } catch (error) {
        toast.error(t.queueActionFailed(messageOf(error)));
      } finally {
        setQueueBusyId(null);
      }
    },
    [selected, queueBusyId, queueRemoveRpc, refreshQueue, toast, t],
  );

  const promoteQueued = useCallback(
    async (item: QueuedMessageItem) => {
      if (!selected || queueBusyId) return;
      setQueueBusyId(item.id);
      try {
        const result = await queuePromoteRpc({ threadId: selected.id, itemId: item.id });
        if (!result.ok) {
          toast.error(t.queueActionFailed("not_found"));
        }
        await refreshQueue();
      } catch (error) {
        toast.error(t.queueActionFailed(messageOf(error)));
      } finally {
        setQueueBusyId(null);
      }
    },
    [selected, queueBusyId, queuePromoteRpc, refreshQueue, toast, t],
  );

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
    [archiveRpc, setSelectedId, toast, refresh, t],
  );

  const saveRename = useCallback(
    async (target: ThreadView, title: string): Promise<boolean> => {
      try {
        await renameRpc({ threadId: target.id, title });
        toast.show(t.renamedToast, { variant: "success" });
        void refresh();
        return true;
      } catch (error) {
        toast.error(t.renameFailed(messageOf(error)));
        return false;
      }
    },
    [renameRpc, toast, refresh, t],
  );

  const togglePin = useCallback(
    async (target: ThreadView) => {
      try {
        await pinRpc({ threadId: target.id, pinned: !target.pinned });
        toast.show(target.pinned ? t.unpinnedToast : t.pinnedToast, { variant: "success" });
        await refresh();
      } catch (error) {
        toast.error(t.pinFailed(messageOf(error)));
      }
    },
    [pinRpc, toast, refresh, t],
  );

  /* ---------------- 渲染 ---------------- */

  const keyboardStyles = resolveKeyboardStyles(
    Platform.OS,
    selected?.state === "open" && AgentChatView !== null,
    keyboardInset,
  );

  return (
    <View ref={rootRef} style={[styles.root, keyboardStyles.root]}>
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
            <Text numberOfLines={1} style={[styles.muted, { flexShrink: 1 }]}>
              {t.noThreads}
            </Text>
          ) : (
            <ScrollView
              ref={tabStrip}
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0, flexShrink: 1, minWidth: 0 }}
              contentContainerStyle={styles.headerRow}
              onLayout={(event) => setTabStripWidth(event.nativeEvent.layout.width)}
              onScroll={(event) => {
                tabOffset.current = event.nativeEvent.contentOffset.x;
              }}
              scrollEventThrottle={16}
            >
              {tabThreads.map((thread) => {
                const active = thread.id === selectedId;
                const meta = statusMeta(statusOf(thread), theme, t);
                return (
                  <Pressable
                    key={thread.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onLayout={(event) => {
                      tabLayouts.current.set(thread.id, event.nativeEvent.layout);
                      if (active) revealSelectedTab();
                    }}
                    accessibilityLabel={displayTitle(thread)}
                    style={[
                      styles.tab,
                      active
                        ? {
                            borderColor: theme.colors.accent,
                            backgroundColor: theme.colors.surface2,
                          }
                        : null,
                    ]}
                    onPress={() => setSelectedId(thread.id)}
                  >
                    <View
                      style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: meta.color }}
                    />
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
              })}
            </ScrollView>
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
              clearInput();
            }}
          />
          <View style={{ flex: 1, minWidth: 8 }} />
          {showHeaderActions ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.moreSessions}
                hitSlop={8}
                style={styles.tab}
                onPress={() => setThreadModalOpen(true)}
              >
                <Icon name="List" size={12} color={theme.colors.foregroundMuted} />
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: compact ? 11.5 : 12,
                  }}
                >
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
                      <Icon
                        name="ExternalLink"
                        size={13}
                        color={theme.colors.foregroundMuted}
                      />
                      <Text style={styles.headerMenuItemText}>{t.openTab}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    style={styles.headerMenuItem}
                    onPress={openPluginSettings}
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
              {t.updateBannerBody(PLUGIN_VERSION, updateInfo.latest, updateInfo.requiredPaseo ?? "?")}
            </Text>
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: 10.5,
                fontFamily: "Menlo",
              }}
            >
              paseo plugin update paseo-bytheway
            </Text>
            <Pressable
              accessibilityRole="button"
              style={{ alignSelf: "flex-end" }}
              onPress={() => setUpdateDismissed(true)}
            >
              <Text style={{ color: theme.colors.accent, fontSize: 11 }}>
                {t.updateBannerDismiss}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Transcript */}
      <View style={styles.transcript}>
        {!selected ? (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
              gap: 6,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 13.5, fontWeight: "600" }}>
              {t.emptyTitle}
            </Text>
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: 12,
                textAlign: "center",
              }}
            >
              {t.emptyBody}
            </Text>
          </View>
        ) : selected.state !== "open" ? (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
              gap: 8,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>
              {t.stoppedThread(
                localizeServerMessage(selected.stateReason ?? t.statusStopped, locale),
              )}
            </Text>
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
              composer={false}
            />
          </View>
        ) : (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
              gap: 6,
            }}
          >
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: 12,
                textAlign: "center",
              }}
            >
              {t.agentChatUnavailable}
            </Text>
          </View>
        )}
      </View>

      {/* Composer */}
      <View style={[styles.composer, keyboardStyles.composer]}>
        {queuedMessages.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.queueSheet}
            onPress={() => setQueueSheetOpen(true)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 2,
            }}
          >
            <Icon name="List" size={11} color={theme.colors.statusWarning} />
            <Text numberOfLines={1} style={[styles.muted, { flex: 1 }]}>
              {t.queuedCount(queuedMessages.length)}
            </Text>
            <Icon name="ChevronRight" size={12} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : null}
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
        {selected ? (
          <View style={styles.floatingPillRow}>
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
            placeholder={
              selected && selected.state === "open"
                ? t.inputPlaceholderContinue
                : t.inputPlaceholderNew
            }
            placeholderTextColor={theme.colors.foregroundMuted}
            value={input}
            onChangeText={setInput}
            onKeyPress={onComposerKeyPress}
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
            {showRunControlsInline && !selected ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.profile}
                style={[styles.composerChip, styles.thinkingChip]}
                onPress={openProfilePicker}
              >
                <Text numberOfLines={1} style={styles.modelChipText}>
                  {profileId ? profileLabel : t.profile}
                </Text>
                <Icon name="ChevronDown" size={10} color={theme.colors.foregroundMuted} />
              </Pressable>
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
              {targetProvider ? (
                <ProviderIcon
                  provider={targetProvider}
                  size={12}
                  color={theme.colors.foregroundMuted}
                />
              ) : null}
              <Text numberOfLines={1} ellipsizeMode="tail" style={styles.modelChipText}>
                {!showRunControlsInline && profileId ? profileLabel : currentModelLabel}
              </Text>
              <Icon name="ChevronDown" size={10} color={theme.colors.foregroundMuted} />
            </Pressable>
            {showRunControlsInline && targetThinkingOptions.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.thinkingLabel}
                style={[styles.composerChip, styles.thinkingChip]}
                onPress={openThinking}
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
                onPress={openMode}
              >
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.thinkingChipText}>
                  {`${t.modeLabel}: ${currentModeLabel}`}
                </Text>
                <Icon name="ChevronDown" size={10} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
            {showRunControlsInline && controlsReady
              ? featureCatalog.map((feature) => (
                  <FeatureControl
                    key={feature.id}
                    feature={feature}
                    value={featureValues[feature.id] ?? feature.value}
                    variant="chip"
                    theme={theme}
                    styles={styles}
                    onToggle={toggleFeature}
                    onOpen={openFeature}
                  />
                ))
              : null}
            <View style={{ flex: 1, minWidth: 4 }} />
            {running ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.queueSheet}
                style={styles.composerChip}
                onPress={() => setQueueSheetOpen(true)}
              >
                <Icon name="List" size={11} color={theme.colors.foregroundMuted} />
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {queuedMessages.length > 0 ? String(queuedMessages.length) : t.queueSheet}
                </Text>
              </Pressable>
            ) : null}
            {running && (input.trim() || pendingAttachments.length > 0) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.queueSend}
                disabled={sending}
                style={[styles.composerChip, sending ? { opacity: 0.5 } : null]}
                onPress={() => void enqueueMessage()}
              >
                <Icon name="List" size={11} color={theme.colors.foregroundMuted} />
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {t.queueSend}
                </Text>
              </Pressable>
            ) : null}
            {running ? (
              <TooltipIconButton
                theme={theme}
                label={t.stop}
                icon="Square"
                iconSize={11}
                iconColor={theme.colors.statusDanger}
                style={[
                  styles.stopButton,
                  styles.composerAction,
                  stopping ? { opacity: 0.5 } : null,
                ]}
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
          {sendError ? (
            <Text style={{ color: theme.colors.statusDanger, fontSize: 11 }}>
              {localizeServerMessage(sendError, locale)}
            </Text>
          ) : null}
          {stopHint ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: theme.colors.statusWarning, fontSize: 11, flex: 1 }}>
                {localizeServerMessage(stopHint, locale)}
              </Text>
              {selected ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => navigation?.openAgent({ agentId: selected.agentId })}
                >
                  <Text style={{ color: theme.colors.accent, fontSize: 11 }}>{t.openTab}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {settingsOpen ? (
        <View style={styles.settingsPanel} accessibilityViewIsModal>
          <View style={[styles.header, styles.headerRow]}>
            <Text style={{ flex: 1, color: theme.colors.foreground }}>{t.settings}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.close}
              hitSlop={10}
              onPress={() => setSettingsOpen(false)}
            >
              <Text style={{ color: theme.colors.accent }}>{t.close}</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            <SidekickSettingsScreen theme={theme} layout={layout} />
          </ScrollView>
        </View>
      ) : null}
      <ThreadsSheet
        open={threadModalOpen}
        onClose={() => setThreadModalOpen(false)}
        theme={theme}
        styles={styles}
        threads={threads}
        selectedId={selectedId}
        statusOf={statusOf}
        displayTitle={displayTitle}
        onSelect={setSelectedId}
        onArchive={(threadId) => void archiveSelected(threadId)}
        onRename={setRenameTarget}
        onTogglePin={(thread) => void togglePin(thread)}
      />
      <QueueSheet
        open={queueSheetOpen}
        onClose={() => setQueueSheetOpen(false)}
        theme={theme}
        styles={styles}
        items={queuedMessages}
        busyId={queueBusyId}
        onWithdraw={(item) => void withdrawQueued(item)}
        onPromote={(item) => void promoteQueued(item)}
      />
      <ProfileSheet
        open={profileOpen && !selected}
        onClose={closeProfilePicker}
        theme={theme}
        styles={styles}
        profiles={profiles}
        failed={profilesFailed}
        activeId={profileId}
        onSelect={applyProfile}
        onFollowMain={followMainModel}
      />
      <ModelSheet
        open={modelModalOpen}
        onClose={() => setModelModalOpen(false)}
        theme={theme}
        styles={styles}
        providerLocked={providerLocked}
        lockedProvider={lockedProvider}
        providerCatalog={providerCatalog}
        pickerProvider={pickerProvider}
        onPickerProvider={setPickerProvider}
        rememberModelConfig={rememberModelConfig && !selected?.fromProfile}
        rememberedModelConfigs={rememberedModelConfigs}
        mainAgent={mainAgent ?? null}
        onFollowMain={followMainModel}
        onPickModel={applyModelSelection}
      />
      <RunSettingsSheet
        open={runSettingsOpen}
        onClose={() => setRunSettingsOpen(false)}
        theme={theme}
        styles={styles}
        profileLabel={selected ? undefined : profileLabel}
        onOpenProfile={openProfilePicker}
        currentModelLabel={currentModelLabel}
        thinkingChipLabel={thinkingChipLabel}
        targetThinkingOptions={targetThinkingOptions}
        currentModeLabel={currentModeLabel}
        controlsReady={controlsReady}
        modeCatalog={modeCatalog}
        featureCatalog={featureCatalog}
        featureValues={featureValues}
        onOpenModel={() => {
          setRunSettingsOpen(false);
          void openModelPicker();
        }}
        onOpenThinking={openThinking}
        onOpenMode={openMode}
        onOpenFeature={openFeature}
        onToggleFeature={toggleFeature}
      />
      <ThinkingSheet
        open={thinkingModalOpen}
        onClose={() => setThinkingModalOpen(false)}
        theme={theme}
        styles={styles}
        targetMatchesMain={targetMatchesMain}
        mainThinkingLabel={mainThinkingLabel}
        thinkingChoice={thinkingChoice}
        targetThinkingOptions={targetThinkingOptions}
        onSelect={selectThinking}
      />
      <ModeSheet
        open={modeModalOpen}
        onClose={() => setModeModalOpen(false)}
        theme={theme}
        styles={styles}
        modeCatalog={modeCatalog}
        selectedModeId={selectedModeId}
        onSelect={selectMode}
      />
      <FeatureSheet
        open={featureModalId !== null}
        onClose={() => setFeatureModalId(null)}
        theme={theme}
        styles={styles}
        feature={featureModal}
        featureValues={featureValues}
        onSelectOption={selectFeatureOption}
      />
      <RenameSheet
        target={renameTarget}
        onClose={() => setRenameTarget(null)}
        onSave={saveRename}
        theme={theme}
        styles={styles}
      />
    </View>
  );
}

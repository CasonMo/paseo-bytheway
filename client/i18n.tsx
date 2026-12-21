import { useMemo } from "react";
import { useTranslation } from "@getpaseo/plugin/client";
import { messages } from "./messages";
import { parseBythewayError } from "../shared/errors";

export { messages };

export interface UIStrings {
  close: string;
  cancel: string;
  save: string;
  copied: string;
  copyFailed: string;

  statusRunning: string;
  statusIdle: string;
  statusInitializing: string;
  statusError: string;
  statusStopped: string;
  canceled: string;

  noThreads: string;
  moreSessions: string;
  moreSessionsShort: string;
  openTab: string;
  a11yNewThread: string;
  a11yThreadActions: string;
  moreActions: string;
  settings: string;
  emptyTitle: string;
  emptyBody: string;
  agentChatUnavailable: string;
  thinkingLabel: string;
  thinkingFollow: string;
  thinkingDefault: string;
  thinkingDefaultHint: string;
  thinkingFollowHint: string;
  thinkingSheet: string;
  thinkingSheetHint: string;
  willSwitchThinking: (thinking: string) => string;
  modeLabel: string;
  modeSheet: string;
  modeSheetHint: string;
  providerDefault: string;
  willSwitchControls: string;
  stoppedThread: (reason: string) => string;
  stoppedThreadHint: string;

  inputPlaceholderContinue: string;
  inputPlaceholderNew: string;
  send: string;
  attach: string;
  removeAttachment: string;
  attachmentTooLarge: (limitMb: number) => string;
  attachmentEmpty: string;
  attachmentReadFailed: string;
  tooManyAttachments: (limit: number) => string;
  attachmentsTotalTooLarge: (limitMb: number) => string;
  stop: string;
  stopping: string;
  sentInterruptToast: string;
  sentQueueToast: string;
  willSwitchModel: (model: string) => string;
  providerLocked: (provider: string) => string;
  willRebuild: string;
  willNewThreadChanged: string;
  willNewThread: string;
  feedbackIssue: string;
  feedbackShort: string;
  linkOpenFailed: string;

  threadsSheet: string;
  searchThreads: string;
  noThreadMatches: string;
  currentBadge: string;
  rename: string;
  pin: string;
  unpin: string;
  copyId: string;
  archive: string;
  closeTab: string;
  renameSheet: string;
  threadNamePlaceholder: string;
  modelsSheet: string;
  modelsSheetHint: string;
  modelConfigSheetHint: string;
  model: string;
  profile: string;
  noProfile: string;
  profilesLoading: string;
  profilesFailed: string;
  noProfiles: string;
  profileUnavailable: string;
  modelAndRunSettings: string;
  modelAndRunSettingsHint: string;
  featureOn: string;
  featureOff: string;
  modelConfigRemembered: string;
  modelConfigRestored: string;
  searchModels: string;
  followMain: string;
  noModels: string;
  settingsFallbackHint: string;

  stoppedToast: string;
  archivedToast: string;
  archiveFailed: (error: string) => string;
  renamedToast: string;
  renameFailed: (error: string) => string;
  pinnedToast: string;
  unpinnedToast: string;
  pinFailed: (error: string) => string;
  stopIneffective: string;

  subagentsPillOne: string;
  subagentsPillMany: (count: number) => string;
  subagentsPillRunning: (count: number) => string;
  subagentsPillNeedsInput: (count: number) => string;
  subagentsPillFailed: (count: number) => string;
  subagentsPillAttention: (count: number) => string;
  subagentsTitle: string;
  subagentsStatusNeedsInput: string;
  subagentsStatusAttention: string;
  subagentsArchiveFinished: string;
  subagentsArchiveFinishedBusy: string;
  subagentsNothingToArchive: string;
  subagentsProviderHint: string;
  subagentsArchiveRunningConfirm: string;
  subagentsArchive: string;
  subagentsDetach: string;
  subagentsArchivedToast: string;
  subagentsDetachedToast: string;
  subagentsArchiveFinishedToast: string;
  subagentsOpenParentHint: string;
  subagentsActionFailed: (error: string) => string;

  toolRunning: string;
  toolCompleted: string;
  toolFailed: string;
  backgroundTasks: (count: number) => string;
  queuedCount: (count: number) => string;
  queueSheet: string;
  queueSheetHint: string;
  queueEmpty: string;
  queueWithdraw: string;
  queuePromote: string;
  queueDispatching: string;
  queueSend: string;
  queueActionFailed: (reason: string) => string;
  imageEchoLabel: string;
  imagePreviewTitle: string;
  sideChatBadge: (count: number) => string;

  updateBannerTitle: string;
  updateBannerBody: (current: string, latest: string, paseo: string) => string;
  updateBannerDismiss: string;
}

/** 面板 / 条目文案：跟随宿主 App 语言。 */
export function useT(): UIStrings {
  const { t } = useTranslation(messages);
  return useMemo(
    () => ({
      close: t("close"),
      cancel: t("cancel"),
      save: t("save"),
      copied: t("copied"),
      copyFailed: t("copyFailed"),
      statusRunning: t("statusRunning"),
      statusIdle: t("statusIdle"),
      statusInitializing: t("statusInitializing"),
      statusError: t("statusError"),
      statusStopped: t("statusStopped"),
      canceled: t("canceled"),

      noThreads: t("noThreads"),
      moreSessions: t("moreSessions"),
      moreSessionsShort: t("moreSessionsShort"),
      openTab: t("openTab"),
      a11yNewThread: t("a11yNewThread"),
      a11yThreadActions: t("a11yThreadActions"),
      moreActions: t("moreActions"),
      settings: t("settings"),
      emptyTitle: t("emptyTitle"),
      emptyBody: t("emptyBody"),
      agentChatUnavailable: t("agentChatUnavailable"),
      thinkingLabel: t("thinkingLabel"),
      thinkingFollow: t("thinkingFollow"),
      thinkingDefault: t("thinkingDefault"),
      thinkingDefaultHint: t("thinkingDefaultHint"),
      thinkingFollowHint: t("thinkingFollowHint"),
      thinkingSheet: t("thinkingSheet"),
      thinkingSheetHint: t("thinkingSheetHint"),
      willSwitchThinking: (thinking: string) => t("willSwitchThinking", { thinking }),
      modeLabel: t("modeLabel"),
      modeSheet: t("modeSheet"),
      modeSheetHint: t("modeSheetHint"),
      providerDefault: t("providerDefault"),
      willSwitchControls: t("willSwitchControls"),
      stoppedThread: (reason: string) => t("stoppedThread", { reason }),
      stoppedThreadHint: t("stoppedThreadHint"),

      inputPlaceholderContinue: t("inputPlaceholderContinue"),
      inputPlaceholderNew: t("inputPlaceholderNew"),
      send: t("send"),
      attach: t("attach"),
      removeAttachment: t("removeAttachment"),
      attachmentTooLarge: (limitMb: number) => t("attachmentTooLarge", { limitMb }),
      attachmentEmpty: t("attachmentEmpty"),
      attachmentReadFailed: t("attachmentReadFailed"),
      tooManyAttachments: (limit: number) => t("tooManyAttachments", { limit }),
      attachmentsTotalTooLarge: (limitMb: number) => t("attachmentsTotalTooLarge", { limitMb }),
      stop: t("stop"),
      stopping: t("stopping"),
      sentInterruptToast: t("sentInterruptToast"),
      sentQueueToast: t("sentQueueToast"),
      willSwitchModel: (model: string) => t("willSwitchModel", { model }),
      providerLocked: (provider: string) => t("providerLocked", { provider }),
      willRebuild: t("willRebuild"),
      willNewThreadChanged: t("willNewThreadChanged"),
      willNewThread: t("willNewThread"),
      feedbackIssue: t("feedbackIssue"),
      feedbackShort: t("feedbackShort"),
      linkOpenFailed: t("linkOpenFailed"),

      threadsSheet: t("threadsSheet"),
      searchThreads: t("searchThreads"),
      noThreadMatches: t("noThreadMatches"),
      currentBadge: t("currentBadge"),
      rename: t("rename"),
      pin: t("pin"),
      unpin: t("unpin"),
      copyId: t("copyId"),
      archive: t("archive"),
      closeTab: t("closeTab"),
      renameSheet: t("renameSheet"),
      threadNamePlaceholder: t("threadNamePlaceholder"),
      modelsSheet: t("modelsSheet"),
      modelsSheetHint: t("modelsSheetHint"),
      modelConfigSheetHint: t("modelConfigSheetHint"),
      model: t("model"),
      profile: t("profile"),
      noProfile: t("noProfile"),
      profilesLoading: t("profilesLoading"),
      profilesFailed: t("profilesFailed"),
      noProfiles: t("noProfiles"),
      profileUnavailable: t("profileUnavailable"),
      modelAndRunSettings: t("modelAndRunSettings"),
      modelAndRunSettingsHint: t("modelAndRunSettingsHint"),
      featureOn: t("featureOn"),
      featureOff: t("featureOff"),
      modelConfigRemembered: t("modelConfigRemembered"),
      modelConfigRestored: t("modelConfigRestored"),
      searchModels: t("searchModels"),
      followMain: t("followMain"),
      noModels: t("noModels"),
      settingsFallbackHint: t("settingsFallbackHint"),

      stoppedToast: t("stoppedToast"),
      archivedToast: t("archivedToast"),
      archiveFailed: (error: string) => t("archiveFailed", { error }),
      renamedToast: t("renamedToast"),
      renameFailed: (error: string) => t("renameFailed", { error }),
      pinnedToast: t("pinnedToast"),
      unpinnedToast: t("unpinnedToast"),
      pinFailed: (error: string) => t("pinFailed", { error }),
      stopIneffective: t("stopIneffective"),

      subagentsPillOne: t("subagentsPillOne"),
      subagentsPillMany: (count: number) => t("subagentsPillMany", { count }),
      subagentsPillRunning: (count: number) => t("subagentsPillRunning", { count }),
      subagentsPillNeedsInput: (count: number) => t("subagentsPillNeedsInput", { count }),
      subagentsPillFailed: (count: number) => t("subagentsPillFailed", { count }),
      subagentsPillAttention: (count: number) => t("subagentsPillAttention", { count }),
      subagentsTitle: t("subagentsTitle"),
      subagentsStatusNeedsInput: t("subagentsStatusNeedsInput"),
      subagentsStatusAttention: t("subagentsStatusAttention"),
      subagentsArchiveFinished: t("subagentsArchiveFinished"),
      subagentsArchiveFinishedBusy: t("subagentsArchiveFinishedBusy"),
      subagentsNothingToArchive: t("subagentsNothingToArchive"),
      subagentsProviderHint: t("subagentsProviderHint"),
      subagentsArchiveRunningConfirm: t("subagentsArchiveRunningConfirm"),
      subagentsArchive: t("subagentsArchive"),
      subagentsDetach: t("subagentsDetach"),
      subagentsArchivedToast: t("subagentsArchivedToast"),
      subagentsDetachedToast: t("subagentsDetachedToast"),
      subagentsArchiveFinishedToast: t("subagentsArchiveFinishedToast"),
      subagentsOpenParentHint: t("subagentsOpenParentHint"),
      subagentsActionFailed: (error: string) => t("subagentsActionFailed", { error }),

      toolRunning: t("toolRunning"),
      toolCompleted: t("toolCompleted"),
      toolFailed: t("toolFailed"),
      backgroundTasks: (count: number) => t("backgroundTasks", { count }),
      queuedCount: (count: number) => t("queuedCount", { count }),
      queueSheet: t("queueSheet"),
      queueSheetHint: t("queueSheetHint"),
      queueEmpty: t("queueEmpty"),
      queueWithdraw: t("queueWithdraw"),
      queuePromote: t("queuePromote"),
      queueDispatching: t("queueDispatching"),
      queueSend: t("queueSend"),
      queueActionFailed: (reason: string) => t("queueActionFailed", { reason }),
      imageEchoLabel: t("imageEchoLabel"),
      imagePreviewTitle: t("imagePreviewTitle"),
      sideChatBadge: (count: number) => t("sideChatBadge", { count }),

      updateBannerTitle: t("update.bannerTitle"),
      updateBannerBody: (current: string, latest: string, paseo: string) =>
        t("update.bannerBody", { current, latest, paseo }),
      updateBannerDismiss: t("update.bannerDismiss"),
    }),
    [t],
  );
}

/** 当前 App locale（如 zh-CN / en）。 */
export function useLocale(): string {
  return useTranslation(messages).locale;
}

/** 把服务端返回的中文提示翻译为英文（仅覆盖常见几条，其他保留原文）。 */
export function localizeServerMessage(messageText: string, locale: string): string {
  const coded = parseBythewayError(messageText);
  if (coded) {
    const translations: Record<typeof coded.code, string> = {
      "thread-stopped":
        "This side thread has stopped — rebuild it to continue, or start a new one.",
      "thread-not-found": "Thread not found.",
      "main-agent-missing": "Main session is unavailable.",
      "main-workspace-missing": "The main session has no workspace.",
      "profile-unavailable": "Profile unavailable or changed. Select a profile or model again, or clear the default profile in settings.",
      "provider-locked":
        "An existing side chat cannot switch provider — start a new thread to use another provider.",
      "concurrency-limit":
        "Concurrency limit reached — wait for running side chats to finish.",
      "thread-running": "This side chat is still running — stop it before rebuilding.",
      "cancel-helper-failed": "Failed to request cancellation.",
      "not-running": "Side chat is not running.",
      "control-switch-failed":
        "Agent settings switch failed — the message was not sent. Try again from the side chat panel.",
      "provider-mode-missing": "Could not resolve the provider's default mode.",
    };
    if (locale.toLowerCase().startsWith("zh")) return coded.fallback;
    return translations[coded.code] ?? coded.fallback;
  }
  if (locale.toLowerCase().startsWith("zh")) return messageText;
  if (messageText.includes("该侧聊已停止")) {
    return "This side thread has stopped — rebuild it to continue, or start a new one.";
  }
  if (messageText.includes("并发已达上限")) {
    return "Concurrency limit reached — wait for running side chats to finish.";
  }
  if (messageText.includes("线程不存在")) return "Thread not found.";
  if (messageText.includes("侧聊当前不在运行中")) return "Side chat is not running.";
  if (messageText.includes("仍在运行，请先停止再重建")) {
    return "This side chat is still running — stop it before rebuilding.";
  }
  if (messageText === "已停止") return "Stopped";
  if (messageText === "已归档") return "Archived";
  if (messageText === "会话不存在") return "Session not found";
  if (messageText === "会话已归档或不存在") return "Session archived or unavailable";
  if (messageText.includes("已发起取消请求")) {
    return "Cancellation requested (experimental). If it does not take effect in 5s, open the tab to stop.";
  }
  if (messageText.includes("辅助取消发起失败")) return "Failed to request cancellation.";
  if (messageText.includes("不能切换 provider")) {
    return "An existing side chat cannot switch provider — start a new thread to use another provider.";
  }
  if (messageText.includes("运行配置切换失败")) {
    return "Agent settings switch failed — the message was not sent. Try again from the side chat panel.";
  }
  if (messageText.includes("无法解析 provider 默认模式")) {
    return "Could not resolve the provider's default mode.";
  }
  if (messageText.includes("模型切换失败") || messageText.includes("模型切换未生效")) {
    return "Model switch failed — try again, or start a new thread with the desired model.";
  }
  if (messageText.includes("思考档切换未生效")) {
    return "Thinking level switch failed — the message was not sent. Try another level or open the agent tab.";
  }
  if (messageText.includes("功能项") && messageText.includes("切换未生效")) {
    return "Feature switch failed — the message was not sent. Try again from the side chat panel.";
  }
  if (messageText.includes("模式切换失败") || messageText.includes("模式切换未生效")) {
    return "Mode switch failed — the message was not sent. Try again, or switch the mode from the agent's native tab.";
  }
  if (messageText.includes("Paseo 工具不可用")) {
    return "Paseo tools are unavailable on this host (enable daemon.mcp.injectIntoAgents).";
  }
  if (messageText.includes("主会话不存在")) return "Main session is unavailable.";
  return messageText;
}

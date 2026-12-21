import { useMemo } from "react";
import { useTranslation } from "@getpaseo/plugin/client";
import { messages, resources } from "./messages";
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
  subagentFallback: string;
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
  const { t, locale } = useTranslation(messages);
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
      archiveFailed: (error: string) => t("archiveFailed", { error: localizeServerMessage(error, locale) }),
      renamedToast: t("renamedToast"),
      renameFailed: (error: string) => t("renameFailed", { error: localizeServerMessage(error, locale) }),
      pinnedToast: t("pinnedToast"),
      unpinnedToast: t("unpinnedToast"),
      pinFailed: (error: string) => t("pinFailed", { error: localizeServerMessage(error, locale) }),
      stopIneffective: t("stopIneffective"),

      subagentsPillOne: t("subagentsPillOne"),
      subagentsPillMany: (count: number) => t("subagentsPillMany", { count }),
      subagentsPillRunning: (count: number) => t("subagentsPillRunning", { count }),
      subagentsPillNeedsInput: (count: number) => t("subagentsPillNeedsInput", { count }),
      subagentsPillFailed: (count: number) => t("subagentsPillFailed", { count }),
      subagentsPillAttention: (count: number) => t("subagentsPillAttention", { count }),
      subagentsTitle: t("subagentsTitle"),
      subagentFallback: t("subagentFallback"),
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
      subagentsActionFailed: (error: string) => t("subagentsActionFailed", { error: localizeServerMessage(error, locale) }),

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
      queueActionFailed: (reason: string) => t("queueActionFailed", { reason: localizeServerMessage(reason, locale) }),
      imageEchoLabel: t("imageEchoLabel"),
      imagePreviewTitle: t("imagePreviewTitle"),
      sideChatBadge: (count: number) => t("sideChatBadge", { count }),

      updateBannerTitle: t("update.bannerTitle"),
      updateBannerBody: (current: string, latest: string, paseo: string) =>
        t("update.bannerBody", { current, latest, paseo }),
      updateBannerDismiss: t("update.bannerDismiss"),
    }),
    [t, locale],
  );
}

/** 当前 App locale（如 zh-CN / en）。 */
export function useLocale(): string {
  return useTranslation(messages).locale;
}

// Older threads store status text directly. New RPC failures include a stable code.
const legacyErrors: [RegExp, keyof typeof resources.en.errors][] = [
  [/该侧聊已停止/, "thread-stopped"],
  [/并发已达上限/, "concurrency-limit"],
  [/线程不存在/, "thread-not-found"],
  [/侧聊当前不在运行中/, "not-running"],
  [/仍在运行，请先停止再重建/, "thread-running"],
  [/^已归档$/, "archived"],
  [/^会话不存在$/, "sessionMissing"],
  [/^会话已归档或不存在$/, "sessionArchived"],
  [/已发起取消请求/, "cancelRequested"],
  [/辅助取消发起失败/, "cancel-helper-failed"],
  [/不能切换 provider/, "provider-locked"],
  [/运行配置切换失败/, "control-switch-failed"],
  [/无法解析 provider 默认模式/, "provider-mode-missing"],
  [/模型切换失败|模型切换未生效/, "modelSwitch"],
  [/思考档切换未生效/, "thinkingSwitch"],
  [/功能项.*切换未生效/, "featureSwitch"],
  [/模式切换失败|模式切换未生效/, "modeSwitch"],
  [/Paseo 工具不可用/, "toolsUnavailable"],
  [/主会话不存在/, "main-agent-missing"],
];

export function localizeServerMessage(messageText: string, locale: string): string {
  const language = locale.toLowerCase().split(/[-_]/)[0];
  const catalog = language === "zh" ? resources["zh-CN"]
    : language === "ja" || language === "ko" ? resources[language] : resources.en;
  const coded = parseBythewayError(messageText);
  if (messageText === "not_found") return catalog.errors.queuedMissing;
  if (language === "zh") return coded?.fallback ?? messageText;
  if (coded) {
    const translation = catalog.errors[coded.code];
    return typeof translation === "string" ? translation : coded.fallback;
  }
  if (messageText === "已停止") return catalog.statusStopped;
  const match = legacyErrors.find(([pattern]) => pattern.test(messageText));
  return match ? catalog.errors[match[1]] : messageText;
}

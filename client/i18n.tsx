import { useMemo } from "react";
import { useTranslation } from "@getpaseo/plugin/client";
import { messages } from "./messages";
import type { ToolGroupCounts } from "./transcript/tool-groups";

export type { PluginMessage } from "@getpaseo/plugin/client";
export { messages };

export interface UIStrings {
  close: string;
  cancel: string;
  save: string;
  copy: string;
  copied: string;
  copyFailed: string;
  stats: string;
  workedFor: (duration: string) => string;
  expand: string;
  collapse: string;
  expandAll: string;
  processing: string;

  connLive: string;
  connRestored: string;
  connError: string;
  connConnecting: string;

  statusRunning: string;
  statusIdle: string;
  statusInitializing: string;
  statusError: string;
  statusStopped: string;

  panelTitle: string;
  noThreads: string;
  moreSessions: string;
  moreSessionsShort: string;
  openTab: string;
  backToMain: string;
  a11ySettings: string;
  a11yNewThread: string;
  a11yThreadActions: string;
  moreActions: string;
  settings: string;
  willNewThreadShort: string;

  emptyTitle: string;
  emptyBody: string;
  emptyTranscript: string;
  thinking: string;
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
  sending: string;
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
  willSendTo: (title: string) => string;
  willSwitchModel: (model: string) => string;
  providerLocked: (provider: string) => string;
  willRebuild: string;
  willNewThreadChanged: string;
  willNewThread: string;
  jumpToBottom: string;
  feedbackIssue: string;
  feedbackShort: string;
  linkOpenFailed: string;

  threadsSheet: string;
  searchThreads: string;
  noThreadMatches: string;
  currentBadge: string;
  rename: string;
  copyId: string;
  archive: string;
  closeTab: string;
  renameSheet: string;
  threadNamePlaceholder: string;
  modelsSheet: string;
  modelsSheetHint: string;
  modelConfigSheetHint: string;
  model: string;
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
  permissionFailed: (error: string) => string;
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

  answering: string;
  answeringElapsed: (elapsed: string) => string;
  timePrefix: string;
  failedPrefix: (error: string) => string;
  canceled: string;

  permissionTitle: string;
  toolRequest: string;
  allow: string;
  deny: string;
  questionSubmit: string;
  questionClose: string;
  questionOther: string;
  questionPrev: string;
  questionNext: string;

  reasoningRunning: string;
  reasoning: string;
  toolRunning: string;
  toolCompleted: string;
  toolFailed: string;
  toolCanceled: string;
  turnGroupWork: string;
  toolGroupSummary: (counts: ToolGroupCounts) => string;
  backgroundTasks: (count: number) => string;
  sideChatComposerAction: string;
  sideChatBadge: (count: number) => string;
  compactionLoading: string;
  compactionDone: string;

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
      copy: t("copy"),
      copied: t("copied"),
      copyFailed: t("copyFailed"),
      stats: t("stats"),
      workedFor: (duration: string) => t("workedFor", { duration }),
      expand: t("expand"),
      collapse: t("collapse"),
      expandAll: t("expandAll"),
      processing: t("processing"),

      connLive: t("connLive"),
      connRestored: t("connRestored"),
      connError: t("connError"),
      connConnecting: t("connConnecting"),

      statusRunning: t("statusRunning"),
      statusIdle: t("statusIdle"),
      statusInitializing: t("statusInitializing"),
      statusError: t("statusError"),
      statusStopped: t("statusStopped"),

      panelTitle: t("panelTitle"),
      noThreads: t("noThreads"),
      moreSessions: t("moreSessions"),
      moreSessionsShort: t("moreSessionsShort"),
      openTab: t("openTab"),
      backToMain: t("backToMain"),
      a11ySettings: t("a11ySettings"),
      a11yNewThread: t("a11yNewThread"),
      a11yThreadActions: t("a11yThreadActions"),
      moreActions: t("moreActions"),
      settings: t("settings"),
      willNewThreadShort: t("willNewThreadShort"),

      emptyTitle: t("emptyTitle"),
      emptyBody: t("emptyBody"),
      emptyTranscript: t("emptyTranscript"),
      thinking: t("thinking"),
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
      sending: t("sending"),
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
      willSendTo: (title: string) => t("willSendTo", { title }),
      willSwitchModel: (model: string) => t("willSwitchModel", { model }),
      providerLocked: (provider: string) => t("providerLocked", { provider }),
      willRebuild: t("willRebuild"),
      willNewThreadChanged: t("willNewThreadChanged"),
      willNewThread: t("willNewThread"),
      jumpToBottom: t("jumpToBottom"),
      feedbackIssue: t("feedbackIssue"),
      feedbackShort: t("feedbackShort"),
      linkOpenFailed: t("linkOpenFailed"),

      threadsSheet: t("threadsSheet"),
      searchThreads: t("searchThreads"),
      noThreadMatches: t("noThreadMatches"),
      currentBadge: t("currentBadge"),
      rename: t("rename"),
      copyId: t("copyId"),
      archive: t("archive"),
      closeTab: t("closeTab"),
      renameSheet: t("renameSheet"),
      threadNamePlaceholder: t("threadNamePlaceholder"),
      modelsSheet: t("modelsSheet"),
      modelsSheetHint: t("modelsSheetHint"),
      modelConfigSheetHint: t("modelConfigSheetHint"),
      model: t("model"),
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
      permissionFailed: (error: string) => t("permissionFailed", { error }),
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

      answering: t("answering"),
      answeringElapsed: (elapsed: string) => t("answeringElapsed", { elapsed }),
      timePrefix: t("timePrefix"),
      failedPrefix: (error: string) => t("failedPrefix", { error }),
      canceled: t("canceled"),

      permissionTitle: t("permissionTitle"),
      toolRequest: t("toolRequest"),
      allow: t("allow"),
      deny: t("deny"),
      questionSubmit: t("questionSubmit"),
      questionClose: t("questionClose"),
      questionOther: t("questionOther"),
      questionPrev: t("questionPrev"),
      questionNext: t("questionNext"),

      reasoningRunning: t("reasoningRunning"),
      reasoning: t("reasoning"),
      toolRunning: t("toolRunning"),
      toolCompleted: t("toolCompleted"),
      toolFailed: t("toolFailed"),
      toolCanceled: t("toolCanceled"),
      turnGroupWork: t("turnGroupWork"),
      toolGroupSummary: (counts) => {
        const parts: string[] = [];
        if (counts.editedFiles > 0) {
          parts.push(t("toolGroupEditedFiles", { count: counts.editedFiles }));
        }
        if (counts.commands > 0) {
          parts.push(t("toolGroupCommands", { count: counts.commands }));
        }
        if (counts.readFiles > 0) {
          parts.push(t("toolGroupReadFiles", { count: counts.readFiles }));
        }
        if (counts.searches > 0) {
          parts.push(t("toolGroupSearches", { count: counts.searches }));
        }
        if (counts.otherTools > 0) {
          parts.push(t("toolGroupOtherTools", { count: counts.otherTools }));
        }
        if (parts.length === 0) {
          return t("toolGroupFallback", { count: counts.total });
        }
        const conjunction = t("toolGroupAnd");
        const joined =
          parts.length === 1
            ? parts[0]!
            : parts.length === 2
              ? `${parts[0]} ${conjunction} ${parts[1]}`
              : `${parts.slice(0, -1).join(", ")}, ${conjunction} ${parts.at(-1)}`;
        return joined.charAt(0).toUpperCase() + joined.slice(1);
      },
      backgroundTasks: (count: number) => t("backgroundTasks", { count }),
      sideChatComposerAction: t("sideChatComposerAction"),
      sideChatBadge: (count: number) => t("sideChatBadge", { count }),
      compactionLoading: t("compactionLoading"),
      compactionDone: t("compactionDone"),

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
  if (locale.toLowerCase().startsWith("zh")) return messageText;
  if (messageText.includes("该侧聊已停止")) {
    return "This side thread has stopped — rebuild it to continue, or start a new one.";
  }
  if (messageText.includes("并发已达上限")) {
    return "Concurrency limit reached — wait for running side chats to finish.";
  }
  if (messageText.includes("线程不存在")) return "Thread not found.";
  if (messageText.includes("侧聊当前不在运行中")) return "Side chat is not running.";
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

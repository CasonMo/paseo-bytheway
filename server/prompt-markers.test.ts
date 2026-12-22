import { describe, expect, it } from "vitest";
import { promptCopy, resolvePromptLocale } from "./prompt-markers";

describe("resolvePromptLocale", () => {
  it.each(["zh", "zh-CN", "zh_CN", "ZH-hant", " zh-TW "])(
    "maps %s to Chinese",
    (locale) => {
      expect(resolvePromptLocale(locale)).toBe("zh");
    },
  );

  it.each(["en", "en-US", "ja-JP", "ko-KR", "", null, undefined])(
    "falls back to English for %s",
    (locale) => {
      expect(resolvePromptLocale(locale)).toBe("en");
    },
  );
});

describe("promptCopy", () => {
  it("localizes title prompts, prefixes and helper titles", () => {
    const zh = promptCopy("zh-CN");
    expect(zh.titlePrefix).toBe("[侧聊]");
    expect(zh.titleHelperTitle).toBe("[侧聊·命名]");
    expect(zh.titlePrompt("检查代码")).toContain("4~10 个汉字");

    const en = promptCopy("en-US");
    expect(en.titlePrefix).toBe("[ByTheWay]");
    expect(en.titleHelperTitle).toBe("[ByTheWay·Title]");
    expect(en.titlePrompt("Review the code")).toContain("English title");
    expect(en.titlePrompt("Review the code")).toContain("4-10 words");
    expect(en.titlePrompt("Review the code")).not.toContain("汉字");
  });

  it("keeps English agent-facing copy free of Chinese text", () => {
    const en = promptCopy("en-US");
    const texts = [
      en.userRole,
      en.assistantRole,
      en.toolFailed,
      en.toolCanceled,
      en.toolHasResults,
      en.snapshotHeader("2026-01-01T00:00:00.000Z", true),
      en.recentMessagesHeading,
      en.recentActionsHeading,
      en.snapshotEmpty,
      en.incrementHeader("2026-01-01T00:00:00.000Z"),
      en.newActionsHeading,
      en.briefHeader,
      en.mainAgentLabel,
      en.mainTitleLabel,
      en.workingDirectoryLabel,
      en.latestUserMessageLabel,
      en.systemIntro,
      en.systemContext("agent-1", true, false),
      en.systemContext("agent-1", false, true),
      en.systemModeAsk,
      en.systemModeProvider,
      en.systemModeWork,
      en.systemClosing,
      en.continuationPrompt("agent-old"),
      en.previousThreadSummary,
      en.continuationSummarySuffix,
      en.rebuildPrompt("agent-old"),
      en.rebuiltThreadSummary,
      en.rebuiltSummarySuffix,
      en.emptyRebuildSummary,
      en.emptyRebuildWait,
      en.titlePrefix,
      en.cancelHelperTitle,
      en.titlePrompt("Review the code"),
      en.cancelHelperPrompt("agent-1"),
    ];
    for (const text of texts) expect(text).not.toMatch(/\p{Script=Han}/u);
  });
});

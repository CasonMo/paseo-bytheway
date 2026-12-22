import { describe, expect, it } from "vitest";
import { stripThreadTitlePrefix, THREAD_TITLE_PREFIX } from "./thread-title";

describe("THREAD_TITLE_PREFIX", () => {
  it("uses the localized side-chat prefixes", () => {
    expect(THREAD_TITLE_PREFIX.zh).toBe("[侧聊]");
    expect(THREAD_TITLE_PREFIX.en).toBe("[ByTheWay]");
  });
});

describe("stripThreadTitlePrefix", () => {
  it.each([
    ["[侧聊] 检查代码", "检查代码"],
    ["[侧聊·Build] 检查代码", "检查代码"],
    ["[ByTheWay] Review the code", "Review the code"],
    ["[ByTheWay·Build] Review the code", "Review the code"],
  ])("strips %s", (title, expected) => {
    expect(stripThreadTitlePrefix(title)).toBe(expected);
  });

  it("leaves unprefixed titles unchanged", () => {
    expect(stripThreadTitlePrefix("Review [ByTheWay] behavior")).toBe(
      "Review [ByTheWay] behavior",
    );
  });
});

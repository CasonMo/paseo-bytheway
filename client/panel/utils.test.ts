import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../shared/contracts";
import { displayThreadTitle, stripThreadPrefix, threadTitleSuffixes } from "./utils";

function thread(id: string, title: string): ThreadView {
  return { id, title } as ThreadView;
}

describe("thread titles", () => {
  it("strips the side-chat prefix", () => {
    expect(stripThreadPrefix("[侧聊] 检查代码")).toBe("检查代码");
    expect(stripThreadPrefix("[侧聊·Build] 检查代码")).toBe("检查代码");
  });

  it("adds suffixes only to duplicated titles", () => {
    const threads = [
      thread("a", "[侧聊] 检查代码"),
      thread("b", "[侧聊] 检查代码"),
      thread("c", "[侧聊] 另一个问题"),
    ];
    const suffixes = threadTitleSuffixes(threads);
    expect(suffixes.get("a")).toBe("#1");
    expect(suffixes.get("b")).toBe("#2");
    expect(suffixes.get("c")).toBeUndefined();
    expect(displayThreadTitle(threads[1], suffixes)).toBe("检查代码 #2");
  });
});

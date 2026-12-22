import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../shared/contracts";
import {
  displayThreadTitle,
  openThreadTabs,
  stripThreadPrefix,
  tabScrollOffset,
  threadTitleSuffixes,
} from "./utils";

function thread(id: string, title: string): ThreadView {
  return { id, title } as ThreadView;
}

describe("thread tabs", () => {
  it("keeps every open thread in directory order after creating more sessions", () => {
    const threads: ThreadView[] = [
      { ...thread("a", "Pinned"), state: "open", pinned: true },
      { ...thread("d", "New"), state: "open" },
      { ...thread("c", "Archived"), state: "stopped" },
      { ...thread("b", "Earlier"), state: "open" },
      { ...thread("e", "Unavailable"), state: "dead" },
    ];
    expect(openThreadTabs(threads).map((tab) => tab.id)).toEqual(["a", "d", "b"]);
  });

  it("reveals the selected tab at either edge without moving a visible tab", () => {
    expect(tabScrollOffset({ x: 240, width: 114 }, 220, 0)).toBe(134);
    expect(tabScrollOffset({ x: 0, width: 114 }, 220, 134)).toBe(0);
    expect(tabScrollOffset({ x: 120, width: 114 }, 220, 100)).toBe(100);
  });
});

describe("thread titles", () => {
  it("strips the side-chat prefix", () => {
    expect(stripThreadPrefix("[侧聊] 检查代码")).toBe("检查代码");
    expect(stripThreadPrefix("[侧聊·Build] 检查代码")).toBe("检查代码");
    expect(stripThreadPrefix("[ByTheWay] 检查代码")).toBe("检查代码");
    expect(stripThreadPrefix("[ByTheWay·Build] 检查代码")).toBe("检查代码");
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

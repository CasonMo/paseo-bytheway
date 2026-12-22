import { describe, expect, it } from "vitest";
import {
  isMobileComposer,
  resolveComposerEnterAction,
  type ComposerKeyContext,
  type ComposerKeyInput,
} from "./composer-keys";

const desktop: ComposerKeyContext = {
  platform: "web",
  compact: false,
  mobileEnterBehavior: "newline",
};
const mobileNewline: ComposerKeyContext = {
  platform: "android",
  compact: true,
  mobileEnterBehavior: "newline",
};
const mobileSend: ComposerKeyContext = {
  platform: "android",
  compact: true,
  mobileEnterBehavior: "send",
};
const compactWebNewline: ComposerKeyContext = {
  platform: "web",
  compact: true,
  mobileEnterBehavior: "newline",
};

function enter(overrides: Partial<ComposerKeyInput> = {}): ComposerKeyInput {
  return { key: "Enter", ...overrides };
}

describe("isMobileComposer", () => {
  it("treats native and compact touch web layouts as mobile", () => {
    expect(isMobileComposer("android", true)).toBe(true);
    expect(isMobileComposer("ios", false)).toBe(true);
    expect(isMobileComposer("web", true)).toBe(true);
    expect(isMobileComposer("web", false)).toBe(false);
  });
});

describe("resolveComposerEnterAction", () => {
  it("keeps desktop shortcuts unchanged", () => {
    expect(resolveComposerEnterAction(enter(), desktop)).toBe("send");
    expect(resolveComposerEnterAction(enter({ shiftKey: true }), desktop)).toBe("none");
    expect(resolveComposerEnterAction(enter({ metaKey: true }), desktop)).toBe("queue");
    expect(resolveComposerEnterAction(enter({ ctrlKey: true }), desktop)).toBe("queue");
    expect(
      resolveComposerEnterAction(enter({ shiftKey: true, metaKey: true }), desktop),
    ).toBe("none");
  });

  it("inserts a newline on mobile by default", () => {
    expect(resolveComposerEnterAction(enter(), mobileNewline)).toBe("none");
    expect(resolveComposerEnterAction(enter(), compactWebNewline)).toBe("none");
  });

  it("sends on Shift+Enter when mobile Enter inserts a newline", () => {
    expect(resolveComposerEnterAction(enter({ shiftKey: true }), compactWebNewline)).toBe("send");
    expect(
      resolveComposerEnterAction(enter({ shiftKey: true, metaKey: true }), compactWebNewline),
    ).toBe("none");
  });

  it("queues on Cmd/Ctrl+Enter in mobile newline mode", () => {
    expect(resolveComposerEnterAction(enter({ metaKey: true }), compactWebNewline)).toBe("queue");
    expect(resolveComposerEnterAction(enter({ ctrlKey: true }), mobileNewline)).toBe("queue");
    expect(
      resolveComposerEnterAction(
        enter({ getModifierState: (modifier) => modifier === "Control" }),
        compactWebNewline,
      ),
    ).toBe("queue");
  });

  it("sends on mobile Enter when configured", () => {
    expect(resolveComposerEnterAction(enter(), mobileSend)).toBe("send");
    expect(resolveComposerEnterAction(enter({ shiftKey: true }), mobileSend)).toBe("none");
    expect(resolveComposerEnterAction(enter({ metaKey: true }), mobileSend)).toBe("queue");
  });

  it("ignores other keys and active IME composition", () => {
    expect(resolveComposerEnterAction({ key: "a" }, mobileSend)).toBe("none");
    expect(resolveComposerEnterAction(enter({ isComposing: true }), mobileSend)).toBe("none");
    expect(resolveComposerEnterAction(enter({ keyCode: 229 }), mobileSend)).toBe("none");
  });
});

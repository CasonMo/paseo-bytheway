import { describe, expect, it } from "vitest";
import {
  resolveComposerEnterAction,
  type ComposerKeyContext,
  type ComposerKeyInput,
} from "./composer-keys";

const enterSends: ComposerKeyContext = { sendShortcut: "enter" };
const shiftEnterSends: ComposerKeyContext = { sendShortcut: "shift-enter" };

function enter(overrides: Partial<ComposerKeyInput> = {}): ComposerKeyInput {
  return { key: "Enter", ...overrides };
}

describe("resolveComposerEnterAction", () => {
  it("sends on Enter when Enter is configured", () => {
    expect(resolveComposerEnterAction(enter(), enterSends)).toBe("send");
    expect(resolveComposerEnterAction(enter({ shiftKey: true }), enterSends)).toBe("none");
    expect(resolveComposerEnterAction(enter({ metaKey: true }), enterSends)).toBe("queue");
    expect(resolveComposerEnterAction(enter({ ctrlKey: true }), enterSends)).toBe("queue");
  });

  it("inserts a newline on Enter when Shift+Enter is configured", () => {
    expect(resolveComposerEnterAction(enter(), shiftEnterSends)).toBe("none");
  });

  it("sends on Shift+Enter when Shift+Enter is configured", () => {
    expect(resolveComposerEnterAction(enter({ shiftKey: true }), shiftEnterSends)).toBe("send");
    expect(
      resolveComposerEnterAction(
        enter({ getModifierState: (modifier) => modifier === "Shift" }),
        shiftEnterSends,
      ),
    ).toBe("send");
  });

  it("queues on Cmd/Ctrl+Enter regardless of the send shortcut", () => {
    expect(resolveComposerEnterAction(enter({ metaKey: true }), shiftEnterSends)).toBe("queue");
    expect(resolveComposerEnterAction(enter({ ctrlKey: true }), shiftEnterSends)).toBe("queue");
    expect(
      resolveComposerEnterAction(
        enter({ getModifierState: (modifier) => modifier === "Control" }),
        shiftEnterSends,
      ),
    ).toBe("queue");
  });

  it("ignores other keys and active IME composition", () => {
    expect(resolveComposerEnterAction({ key: "a" }, enterSends)).toBe("none");
    expect(resolveComposerEnterAction(enter({ isComposing: true }), enterSends)).toBe("none");
    expect(resolveComposerEnterAction(enter({ keyCode: 229 }), enterSends)).toBe("none");
  });
});

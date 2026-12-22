import { describe, expect, it } from "vitest";
import { resolveComposerEnterAction, type ComposerKeyInput } from "./composer-keys";

function enter(overrides: Partial<ComposerKeyInput> = {}): ComposerKeyInput {
  return { key: "Enter", ...overrides };
}

describe("resolveComposerEnterAction", () => {
  it("sends on Enter when Enter is configured", () => {
    expect(resolveComposerEnterAction(enter(), "enter")).toBe("send");
    expect(resolveComposerEnterAction(enter({ shiftKey: true }), "enter")).toBe("none");
  });

  it("inserts a newline on Enter when Shift+Enter is configured", () => {
    expect(resolveComposerEnterAction(enter(), "shift-enter")).toBe("none");
  });

  it("sends on Shift+Enter when Shift+Enter is configured", () => {
    expect(resolveComposerEnterAction(enter({ shiftKey: true }), "shift-enter")).toBe("send");
    expect(
      resolveComposerEnterAction(
        enter({ getModifierState: (modifier) => modifier === "Shift" }),
        "shift-enter",
      ),
    ).toBe("send");
  });

  it("queues on Cmd/Ctrl+Enter regardless of the send shortcut", () => {
    expect(resolveComposerEnterAction(enter({ metaKey: true }), "enter")).toBe("queue");
    expect(resolveComposerEnterAction(enter({ ctrlKey: true }), "enter")).toBe("queue");
    expect(resolveComposerEnterAction(enter({ metaKey: true }), "shift-enter")).toBe("queue");
    expect(resolveComposerEnterAction(enter({ ctrlKey: true }), "shift-enter")).toBe("queue");
    expect(
      resolveComposerEnterAction(enter({ shiftKey: true, metaKey: true }), "shift-enter"),
    ).toBe("queue");
    expect(
      resolveComposerEnterAction(enter({ shiftKey: true, ctrlKey: true }), "enter"),
    ).toBe("queue");
    expect(
      resolveComposerEnterAction(
        enter({ getModifierState: (modifier) => modifier === "Control" }),
        "shift-enter",
      ),
    ).toBe("queue");
  });

  it("ignores other keys and active IME composition", () => {
    expect(resolveComposerEnterAction({ key: "a" }, "enter")).toBe("none");
    expect(resolveComposerEnterAction(enter({ isComposing: true }), "enter")).toBe("none");
    expect(resolveComposerEnterAction(enter({ keyCode: 229 }), "enter")).toBe("none");
  });
});

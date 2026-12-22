import type { SidekickSettings } from "../shared/settings";

export type SendShortcut = SidekickSettings["sendShortcut"];
export type ComposerEnterAction = "none" | "send" | "queue";

export interface ComposerKeyInput {
  key: string;
  shiftKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  getModifierState?: (key: string) => boolean;
}

export interface ComposerKeyContext {
  sendShortcut: SendShortcut;
}

export function resolveComposerEnterAction(
  event: ComposerKeyInput,
  context: ComposerKeyContext,
): ComposerEnterAction {
  if (event.isComposing || event.keyCode === 229) return "none";
  if (event.key !== "Enter") return "none";

  const shiftKey = event.shiftKey === true || event.getModifierState?.("Shift") === true;
  const queueShortcut =
    event.metaKey === true ||
    event.ctrlKey === true ||
    event.getModifierState?.("Meta") === true ||
    event.getModifierState?.("Control") === true;

  if (context.sendShortcut === "enter") {
    if (shiftKey) return "none";
    return queueShortcut ? "queue" : "send";
  }

  // Shift+Enter sends: Enter inserts a newline, Shift+Enter sends.
  if (shiftKey) return "send";
  return queueShortcut ? "queue" : "none";
}

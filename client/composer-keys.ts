import type { SendShortcut } from "../shared/settings";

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

export function resolveComposerEnterAction(
  event: ComposerKeyInput,
  sendShortcut: SendShortcut,
): ComposerEnterAction {
  if (event.isComposing || event.keyCode === 229) return "none";
  if (event.key !== "Enter") return "none";

  const shiftKey = event.shiftKey === true || event.getModifierState?.("Shift") === true;
  const queueShortcut =
    event.metaKey === true ||
    event.ctrlKey === true ||
    event.getModifierState?.("Meta") === true ||
    event.getModifierState?.("Control") === true;

  if (queueShortcut) return "queue";

  if (sendShortcut === "enter") return shiftKey ? "none" : "send";
  if (sendShortcut === "shift-enter") return shiftKey ? "send" : "none";
  return "none";
}

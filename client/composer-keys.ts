import type { SidekickSettings } from "../shared/settings";

export type MobileEnterBehavior = SidekickSettings["mobileEnterBehavior"];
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
  platform: string;
  compact: boolean;
  mobileEnterBehavior: MobileEnterBehavior;
}

/** 原生客户端和窄屏/触控 Web 按移动端规则处理 Enter，桌面 Web 保持原有快捷键。 */
export function isMobileComposer(platform: string, compact: boolean): boolean {
  return platform !== "web" || compact;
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

  // 桌面 Web：Enter 发送，Shift+Enter 换行，⌘/Ctrl+Enter 排队（与 Paseo 主输入框一致）。
  if (!isMobileComposer(context.platform, context.compact)) {
    if (shiftKey) return "none";
    return queueShortcut ? "queue" : "send";
  }

  if (context.mobileEnterBehavior === "newline") {
    if (shiftKey && !queueShortcut) return "send";
    if (shiftKey) return "none";
    return queueShortcut ? "queue" : "none";
  }

  if (shiftKey) return "none";
  return queueShortcut ? "queue" : "send";
}

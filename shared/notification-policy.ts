import type { SidekickSettings } from "./settings";

export type PermissionKind = "read" | "write";
export type NotificationKind = "finished" | "failed" | "permission";

/**
 * Server-side notifications have no app locale, so keep the text language-neutral:
 * the icon carries the status and the thread title carries the content.
 */
export function notificationContent(
  kind: NotificationKind,
  threadTitle: string,
): { title: string; body: string } {
  const icon = kind === "finished" ? "✅" : kind === "failed" ? "❌" : "⚠️";
  return { title: `ByTheWay · ${icon}`, body: threadTitle };
}

export function shouldNotifyPermission(
  settings: Pick<SidekickSettings, "notifyOnPermission" | "permissionPolicy">,
  kind: PermissionKind,
): boolean {
  if (!settings.notifyOnPermission) return false;
  if (settings.permissionPolicy === "deny-all") return false;
  if (settings.permissionPolicy === "allow-readonly" && kind === "read") return false;
  return true;
}

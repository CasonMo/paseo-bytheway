import type { PluginTheme } from "@getpaseo/plugin";
import type { ThreadRuntimeStatus, ThreadView } from "../../shared/contracts";
import { stripThreadTitlePrefix } from "../../shared/thread-title";
import type { UIStrings } from "../i18n";

export function openThreadTabs(threads: readonly ThreadView[]): ThreadView[] {
  return threads.filter((thread) => thread.state === "open");
}

export function tabScrollOffset(
  tab: { x: number; width: number },
  viewportWidth: number,
  offset: number,
): number {
  if (tab.x < offset || tab.width >= viewportWidth) return tab.x;
  return Math.max(offset, tab.x + tab.width - viewportWidth);
}

/** Tab / 列表里展示时去掉标题前缀。 */
export function stripThreadPrefix(title: string): string {
  return stripThreadTitlePrefix(title);
}

/** 重名线程自动加 #1/#2 后缀，避免无法区分。 */
export function threadTitleSuffixes(threads: ThreadView[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const thread of threads) {
    const base = stripThreadPrefix(thread.title);
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const suffixes = new Map<string, string>();
  for (const thread of threads) {
    const base = stripThreadPrefix(thread.title);
    if ((counts.get(base) ?? 0) > 1) {
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      suffixes.set(thread.id, `#${n}`);
    }
  }
  return suffixes;
}

export function displayThreadTitle(
  thread: ThreadView,
  suffixes: ReadonlyMap<string, string>,
): string {
  const base = stripThreadPrefix(thread.title);
  const suffix = suffixes.get(thread.id);
  return suffix ? `${base} ${suffix}` : base;
}

export function statusMeta(
  status: ThreadRuntimeStatus,
  theme: PluginTheme,
  t: UIStrings,
): { color: string; label: string } {
  switch (status) {
    case "running":
      return { color: theme.colors.accent, label: t.statusRunning };
    case "idle":
      return { color: theme.colors.statusSuccess, label: t.statusIdle };
    case "initializing":
      return { color: theme.colors.statusWarning, label: t.statusInitializing };
    case "error":
      return { color: theme.colors.statusDanger, label: t.statusError };
    default:
      return { color: theme.colors.foregroundMuted, label: t.statusStopped };
  }
}

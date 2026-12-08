import { type PluginWorkspaceRowBadgeItemProps } from "@getpaseo/plugin/client";
import { WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import { useT } from "./i18n";
import { useSidekickWorkspaceCounts } from "./sidekick-counts";

export function SidekickWorkspaceBadge({ workspaceId }: PluginWorkspaceRowBadgeItemProps) {
  const t = useT();
  const entry = useSidekickWorkspaceCounts(workspaceId);
  if (!entry || entry.total === 0) return null;
  return (
    <WorkspaceRowBadge
      icon="MessagesSquare"
      label={t.sideChatBadge(entry.total)}
      tone={entry.attention > 0 ? "warning" : entry.running > 0 ? "info" : "muted"}
    />
  );
}

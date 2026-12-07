import type { PluginTheme } from "@getpaseo/plugin";
import { Component, memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, Image, Text, View } from "react-native";
import { copyText, Icon, Markdown, StreamedText, TextInput, useToast } from "../host-ui";
import { TooltipIconButton } from "../tooltip-icon-button";
import { useT, type UIStrings } from "../i18n";
import { useMessageAttachments } from "../use-message-attachments";
import { requestImagePreview } from "../image-preview";
import type {
  AssistantItem,
  CompactionItem,
  ErrorItem,
  NoticeItem,
  PendingPermission,
  ReasoningItem,
  TodoItem,
  ToolItem,
  TurnInfo,
  UsageLike,
  UserItem,
} from "../live/types";
import { summarizeToolGroup, type ToolGroupItem, type TranscriptItem, type TurnGroupItem } from "./tool-groups";

/* ------------------------------------------------------------------ */
/* 工具函数                                                             */
/* ------------------------------------------------------------------ */

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return `${minutes}m ${rest}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/** 流式阶段节流渲染值（默认 180ms）。 */
function useThrottledValue<T>(value: T, ms = 180): T {
  const [throttled, setThrottled] = useState(value);
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    const timer = setInterval(() => {
      setThrottled((current) => (Object.is(current, latest.current) ? current : latest.current));
    }, ms);
    return () => clearInterval(timer);
  }, [ms]);
  return throttled;
}

function StatusDot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

function DisclosureRow({
  theme,
  compact,
  icon,
  label,
  expanded,
  onPress,
  trailing,
  mono = false,
  showChevron = true,
  children,
}: {
  theme: PluginTheme;
  compact: boolean;
  icon: string;
  label: string;
  expanded: boolean;
  onPress: () => void;
  trailing?: ReactNode;
  mono?: boolean;
  showChevron?: boolean;
  children?: ReactNode;
}) {
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded }}
        onPress={onPress}
        style={{
          minHeight: compact ? 30 : 32,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 2,
          paddingVertical: compact ? 4 : 5,
        }}
      >
        <Icon name={icon} size={13} color={theme.colors.foregroundMuted} />
        <Text
          numberOfLines={1}
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: compact ? 11.5 : 12,
            fontFamily: mono ? "Menlo" : undefined,
            flex: 1,
          }}
        >
          {label}
        </Text>
        {trailing}
        {showChevron ? (
          <Icon
            name={expanded ? "ChevronDown" : "ChevronRight"}
            size={12}
            color={theme.colors.foregroundMuted}
          />
        ) : null}
      </Pressable>
      {expanded && children ? (
        <View
          style={{
            marginLeft: 10,
            marginTop: 2,
            paddingLeft: 10,
            paddingBottom: 6,
            borderLeftWidth: 1,
            borderLeftColor: theme.colors.border,
            gap: 5,
          }}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* assistant / reasoning                                                 */
/* ------------------------------------------------------------------ */

class MarkdownBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export const AssistantItemView = memo(function AssistantItemView({
  item,
  theme,
  compact,
}: {
  item: AssistantItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  // 宿主 Markdown 在部分 0.19 面板里渲染为空；零高度或异常时降级 StreamedText。
  const throttled = useThrottledValue(item.text);
  const [markdownHeight, setMarkdownHeight] = useState<number | null>(null);
  const [markdownFailed, setMarkdownFailed] = useState(false);
  const showFallback = markdownFailed || markdownHeight === null || markdownHeight === 0;
  return (
    <View style={{ alignSelf: "stretch" }}>
      {showFallback ? (
        <StreamedText
          text={throttled}
          phase={item.phase}
          style={{ color: theme.colors.foreground, fontSize: compact ? 13 : 13.5, lineHeight: compact ? 20 : 21 }}
        />
      ) : null}
      <View onLayout={(event) => setMarkdownHeight(event.nativeEvent.layout.height)}>
        <MarkdownBoundary onError={() => setMarkdownFailed(true)}>
          <Markdown>{throttled}</Markdown>
        </MarkdownBoundary>
      </View>
      {item.phase === "streaming" ? (
        <Text style={{ color: theme.colors.accent, fontSize: 12, marginTop: 2 }}>▍</Text>
      ) : null}
    </View>
  );
});

export const ReasoningItemView = memo(function ReasoningItemView({
  item,
  theme,
  compact,
}: {
  item: ReasoningItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const streaming = item.phase === "streaming";
  return (
    <DisclosureRow
      theme={theme}
      compact={compact}
      icon="Brain"
      label={streaming ? t.reasoningRunning : t.reasoning}
      expanded={expanded}
      onPress={() => setExpanded((value) => !value)}
      trailing={streaming ? <StatusDot color={theme.colors.accent} size={5} /> : null}
    >
      <Text
        selectable
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: compact ? 11.5 : 12,
          lineHeight: compact ? 17 : 18,
        }}
      >
        {item.text}
      </Text>
    </DisclosureRow>
  );
});

/* ------------------------------------------------------------------ */
/* tool call                                                            */
/* ------------------------------------------------------------------ */

const TOOL_ICON: Record<string, string> = {
  shell: "Terminal",
  read: "Eye",
  edit: "Pencil",
  write: "Pencil",
  search: "Search",
};

function toolTitle(item: ToolItem): string {
  const detail = item.detail ?? {};
  const type = String(detail.type ?? "");
  switch (type) {
    case "shell":
      return String(detail.command ?? item.name);
    case "read":
    case "edit":
    case "write":
      return String(detail.filePath ?? item.name);
    case "search":
      return String(detail.query ?? item.name);
    default:
      return item.name;
  }
}

function statusMeta(status: ToolItem["status"], theme: PluginTheme, t: UIStrings): { label: string; color: string } {
  switch (status) {
    case "running":
      return { label: t.toolRunning, color: theme.colors.accent };
    case "completed":
      return { label: t.toolCompleted, color: theme.colors.statusSuccess };
    case "failed":
      return { label: t.toolFailed, color: theme.colors.statusDanger };
    default:
      return { label: t.toolCanceled, color: theme.colors.foregroundMuted };
  }
}

export const ToolItemView = memo(function ToolItemView({
  item,
  theme,
  compact,
}: {
  item: ToolItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const toast = useToast();
  const detail = item.detail ?? {};
  const type = String(detail.type ?? "");
  const status = statusMeta(item.status, theme, t);

  const body = useMemo(() => {
    const lines: Array<{ text: string; color?: string }> = [];
    if (type === "shell") {
      if (typeof detail.output === "string" && detail.output.length > 0) {
        for (const line of detail.output.split("\n")) lines.push({ text: line });
      }
    } else if (type === "edit" && typeof detail.unifiedDiff === "string") {
      for (const line of detail.unifiedDiff.split("\n")) {
        const color = line.startsWith("+") && !line.startsWith("+++")
          ? theme.colors.statusSuccess
          : line.startsWith("-") && !line.startsWith("---")
            ? theme.colors.statusDanger
            : undefined;
        lines.push({ text: line, color });
      }
    } else if ((type === "read" || type === "write") && typeof detail.content === "string") {
      for (const line of detail.content.split("\n")) lines.push({ text: line });
    } else if (type === "search" && typeof detail.content === "string") {
      for (const line of detail.content.split("\n")) lines.push({ text: line });
    }
    return lines;
  }, [detail, type, theme]);


  const copyPayload = () => {
    void (async () => {
      const text =
        type === "shell"
          ? String(detail.command ?? "")
          : type === "edit"
            ? String(detail.unifiedDiff ?? "")
            : String(detail.content ?? toolTitle(item));
      try {
        await copyText(text);
        toast.show(t.copied, { variant: "success" });
      } catch {
        toast.error(t.copyFailed);
      }
    })();
  };

  const hasDetails = body.length > 0 || item.error != null;

  return (
    <DisclosureRow
      theme={theme}
      compact={compact}
      icon={TOOL_ICON[type] ?? "Wrench"}
      label={toolTitle(item)}
      expanded={expanded}
      onPress={() => setExpanded((value) => !value)}
      mono
      showChevron={hasDetails}
      trailing={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {item.status === "running" ? <StatusDot color={status.color} size={5} /> : null}
          <Text style={{ color: status.color, fontSize: 10.5 }}>{status.label}</Text>
        </View>
      }
    >
      {body.length > 0 ? (
        <View style={{ gap: 1 }}>
          {body.map((line, index) => (
            <Text
              key={index}
              selectable
              numberOfLines={1}
              style={{
                fontFamily: "Menlo",
                fontSize: compact ? 10.5 : 11,
                lineHeight: compact ? 15 : 16,
                color: line.color ?? theme.colors.foregroundMuted,
              }}
            >
              {line.text || " "}
            </Text>
          ))}
          <Pressable accessibilityRole="button" onPress={copyPayload} hitSlop={8} style={{ alignSelf: "flex-start", marginTop: 4 }}>
            <Text style={{ color: theme.colors.accent, fontSize: 11 }}>{t.copy}</Text>
          </Pressable>
        </View>
      ) : null}
      {item.error != null ? (
        <Text selectable style={{ color: theme.colors.statusDanger, fontSize: 11.5 }}>
          {typeof item.error === "string" ? item.error : JSON.stringify(item.error)}
        </Text>
      ) : null}
    </DisclosureRow>
  );
});

/* ------------------------------------------------------------------ */
/* tool group                                                           */
/* ------------------------------------------------------------------ */

export const ToolGroupItemView = memo(function ToolGroupItemView({
  item,
  theme,
  compact,
}: {
  item: ToolGroupItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const summary = t.toolGroupSummary(summarizeToolGroup(item.items));
  const running = item.items.some((tool) => tool.status === "running");
  const failed = item.items.some((tool) => tool.status === "failed");

  return (
    <DisclosureRow
      theme={theme}
      compact={compact}
      icon="Wrench"
      label={summary}
      expanded={expanded}
      onPress={() => setExpanded((value) => !value)}
      trailing={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {running ? <StatusDot color={theme.colors.accent} size={5} /> : null}
          {failed ? <Text style={{ color: theme.colors.statusDanger, fontSize: 10.5 }}>{t.toolFailed}</Text> : null}
        </View>
      }
    >
      {item.items.map((tool) => (
        <ToolItemView key={tool.key} item={tool} theme={theme} compact={compact} />
      ))}
    </DisclosureRow>
  );
});

/* ------------------------------------------------------------------ */
/* todo / user / notice / error / compaction                            */
/* ------------------------------------------------------------------ */

export const TodoItemView = memo(function TodoItemView({
  item,
  theme,
  compact,
}: {
  item: TodoItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  return (
    <View
      style={{
        marginLeft: 10,
        paddingLeft: 10,
        paddingVertical: 4,
        borderLeftWidth: 1,
        borderLeftColor: theme.colors.border,
        gap: 4,
      }}
    >
      {item.items.map((entry, index) => {
        const done = entry.status === "completed" || entry.completed === true;
        const active = entry.status === "in_progress";
        return (
          <View key={entry.id ?? index} style={{ flexDirection: "row", gap: 6 }}>
            <Text style={{ color: done ? theme.colors.statusSuccess : theme.colors.foregroundMuted, fontSize: compact ? 11 : 12 }}>
              {done ? "✓" : active ? "◐" : "○"}
            </Text>
            <Text
              style={{
                color: done ? theme.colors.foregroundMuted : theme.colors.foreground,
                fontSize: compact ? 12 : 12.5,
                textDecorationLine: done ? "line-through" : "none",
                flex: 1,
              }}
            >
              {entry.text}
            </Text>
          </View>
        );
      })}
    </View>
  );
});

export const UserItemView = memo(function UserItemView({
  item,
  theme,
  compact,
  threadId,
}: {
  item: UserItem;
  theme: PluginTheme;
  compact: boolean;
  threadId: string | null;
}) {
  const attachments = useMessageAttachments(threadId, item.messageId);
  return (
    <View style={{ alignSelf: "flex-end", maxWidth: "86%" }}>
      <View
        style={{
          backgroundColor: theme.colors.surface2,
          borderRadius: 12,
          paddingHorizontal: 10,
          paddingVertical: 10,
        }}
      >
        {attachments.length > 0 ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 6,
              marginBottom: item.text ? 6 : 0,
            }}
          >
            {attachments.map((attachment, index) =>
              attachment.kind === "image" && attachment.data ? (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={attachment.fileName}
                  onPress={() =>
                    requestImagePreview({
                      uri: `data:${attachment.mimeType};base64,${attachment.data}`,
                      title: attachment.fileName,
                    })
                  }
                >
                  <Image
                    source={{ uri: `data:${attachment.mimeType};base64,${attachment.data}` }}
                    style={{ width: 48, height: 48, borderRadius: 6 }}
                    resizeMode="cover"
                  />
                </Pressable>
              ) : (
                <View
                  key={index}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    borderRadius: 6,
                    paddingHorizontal: 6,
                    paddingVertical: 3,
                  }}
                >
                  <Icon name="File" size={12} color={theme.colors.foregroundMuted} />
                  <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={{ color: theme.colors.foregroundMuted, fontSize: 11, maxWidth: 140 }}
                  >
                    {attachment.fileName}
                  </Text>
                </View>
              ),
            )}
          </View>
        ) : null}
        {item.text ? (
          <Text selectable style={{ color: theme.colors.foreground, fontSize: compact ? 12.5 : 13.5, lineHeight: compact ? 19 : 21 }}>
            {item.text}
          </Text>
        ) : null}
      </View>
    </View>
  );
});

export const NoticeItemView = memo(function NoticeItemView({
  item,
  theme,
  compact,
}: {
  item: NoticeItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  const color =
    item.level === "error"
      ? theme.colors.statusDanger
      : item.level === "warning"
        ? theme.colors.statusWarning
        : theme.colors.foregroundMuted;
  return (
    <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
      <Text style={{ color, fontSize: compact ? 11.5 : 12.5 }}>•</Text>
      <Text selectable style={{ color, fontSize: compact ? 12 : 12.5, lineHeight: compact ? 18 : 19, flex: 1 }}>
        {item.message}
      </Text>
    </View>
  );
});

export const ErrorItemView = memo(function ErrorItemView({
  item,
  theme,
  compact,
}: {
  item: ErrorItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  return (
    <View
      style={{
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.statusDanger,
        padding: 8,
        backgroundColor: theme.colors.surface0,
      }}
    >
      <Text selectable style={{ color: theme.colors.statusDanger, fontSize: compact ? 12 : 12.5, lineHeight: compact ? 18 : 19 }}>
        {item.message}
      </Text>
    </View>
  );
});

export const CompactionItemView = memo(function CompactionItemView({
  item,
  theme,
  compact,
}: {
  item: CompactionItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  const t = useT();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.border }} />
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: compact ? 10.5 : 11 }}>
        {item.status === "loading" ? t.compactionLoading : t.compactionDone}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.border }} />
    </View>
  );
});

/* ------------------------------------------------------------------ */
/* turn 状态行                                                          */
/* ------------------------------------------------------------------ */

export function TurnStatusLine({
  turn,
  agentRunning,
  theme,
  compact,
}: {
  turn: TurnInfo;
  agentRunning?: boolean;
  theme: PluginTheme;
  compact: boolean;
}) {
  const t = useT();
  const running = turn.status === "running" || (Boolean(agentRunning) && turn.status === "idle");
  const now = useNow(running);
  if (!running && turn.status !== "failed" && turn.status !== "canceled") return null;

  const started = turn.startedAt ?? now;
  const elapsed = (turn.finishedAt ?? now) - started;
  const usage = turn.usage;
  const parts: string[] = [];
  if (turn.status === "completed") {
    parts.push(`${t.timePrefix} ${formatDuration(elapsed)}`);
    if (usage?.outputTokens != null) parts.push(`↓${usage.inputTokens ?? 0} ↑${usage.outputTokens}`);
    if (usage?.totalCostUsd != null) parts.push(`$${usage.totalCostUsd.toFixed(4)}`);
    if (usage?.contextWindowUsedTokens != null && usage?.contextWindowMaxTokens) {
      parts.push(`ctx ${Math.round((usage.contextWindowUsedTokens / usage.contextWindowMaxTokens) * 100)}%`);
    }
  }

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {running ? <StatusDot color={theme.colors.accent} size={6} /> : null}
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: compact ? 11 : 11.5 }}>
        {running
          ? turn.status === "running" && turn.startedAt
            ? t.answeringElapsed(formatDuration(elapsed))
            : t.answering
          : turn.status === "completed"
            ? parts.join(" · ")
            : turn.status === "failed"
              ? t.failedPrefix(turn.error ?? "")
              : t.canceled}
      </Text>
    </View>
  );
}

export function AssistantMessageFooter({
  text,
  usage,
  durationMs,
  theme,
  compact,
}: {
  text: string;
  usage: UsageLike | null;
  durationMs: number | null;
  theme: PluginTheme;
  compact: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const [statsOpen, setStatsOpen] = useState(false);
  const stats: string[] = [];
  if (usage?.inputTokens != null) stats.push(`↓${usage.inputTokens}`);
  if (usage?.outputTokens != null) stats.push(`↑${usage.outputTokens}`);
  if (usage?.totalCostUsd != null) stats.push(`$${usage.totalCostUsd.toFixed(4)}`);
  if (usage?.contextWindowUsedTokens != null && usage.contextWindowMaxTokens) {
    stats.push(`ctx ${Math.round((usage.contextWindowUsedTokens / usage.contextWindowMaxTokens) * 100)}%`);
  }

  const copy = () => {
    void copyText(text)
      .then(() => toast.show(t.copied, { variant: "success" }))
      .catch(() => toast.error(t.copyFailed));
  };

  return (
    <View style={{ marginTop: 2, gap: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 2, paddingVertical: 3 }}>
        <TooltipIconButton
          theme={theme}
          label={t.copy}
          icon="Copy"
          iconSize={14}
          iconColor={theme.colors.foregroundMuted}
          style={{ padding: 2 }}
          align="left"
          onPress={copy}
        />
        {stats.length > 0 ? (
          <TooltipIconButton
            theme={theme}
            label={t.stats}
            icon="BarChart3"
            iconSize={14}
            iconColor={theme.colors.foregroundMuted}
            style={{ padding: 2 }}
            align="left"
            onPress={() => setStatsOpen((value) => !value)}
          />
        ) : null}
        {durationMs != null ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: compact ? 10.5 : 11 }}>
            {t.workedFor(formatDuration(durationMs))}
          </Text>
        ) : null}
      </View>
      {statsOpen && stats.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: 2 }}>
          {stats.map((part) => (
            <Text key={part} style={{ color: theme.colors.foregroundMuted, fontSize: compact ? 10.5 : 11 }}>
              {part}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 权限横幅                                                             */
/* ------------------------------------------------------------------ */

type PermissionRespond = (response: {
  behavior: "allow" | "deny";
  selectedActionId?: string;
  updatedInput?: Record<string, unknown>;
}) => void;

interface QuestionLike {
  question: string;
  header: string;
  options?: { label: string; description?: string }[];
  multiSelect?: boolean;
  allowOther?: boolean;
  isOther?: boolean;
}

function readQuestions(input: unknown): QuestionLike[] {
  if (!input || typeof input !== "object") return [];
  const list = (input as { questions?: unknown }).questions;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (entry): entry is QuestionLike =>
      !!entry &&
      typeof entry === "object" &&
      typeof (entry as QuestionLike).question === "string" &&
      typeof (entry as QuestionLike).header === "string",
  );
}

/** OpenCode question 类请求：渲染为问题选项面板，提交 answers 而非简单 allow。 */
function QuestionForm({
  permission,
  theme,
  compact,
  responding,
  onRespond,
}: {
  permission: PendingPermission;
  theme: PluginTheme;
  compact: boolean;
  responding: boolean;
  onRespond: PermissionRespond;
}) {
  const t = useT();
  const questions = useMemo(
    () => readQuestions(permission.request.input),
    [permission.request.input],
  );
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [others, setOthers] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);

  const total = questions.length;
  const index = Math.min(step, Math.max(total - 1, 0));
  const q = questions[index];
  const isLast = index >= total - 1;

  /** 单选点选后自动进入下一题；多选/「其他」输入后手动下一步。 */
  const pick = (question: QuestionLike, label: string) => {
    setSelected((prev) => {
      const current = prev[question.header] ?? [];
      if (question.multiSelect) {
        return {
          ...prev,
          [question.header]: current.includes(label)
            ? current.filter((value) => value !== label)
            : [...current, label],
        };
      }
      return { ...prev, [question.header]: [label] };
    });
    if (!question.multiSelect && !isLast && !responding) {
      setStep(index + 1);
    }
  };

  const hasValue = questions.some(
    (question) =>
      (selected[question.header]?.length ?? 0) > 0 ||
      (others[question.header] ?? "").trim().length > 0,
  );

  const submit = () => {
    const answers: Record<string, string> = {};
    for (const question of questions) {
      const values = [...(selected[question.header] ?? [])];
      const other = (others[question.header] ?? "").trim();
      if (other) values.push(other);
      answers[question.header] = values.join(",");
    }
    onRespond({ behavior: "allow", updatedInput: { answers } });
  };

  if (!q) return null;

  const showOther = q.allowOther === true || q.isOther === true || (q.options?.length ?? 0) === 0;

  const navButton = (label: string, onPress: () => void, primary: boolean, disabled: boolean) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        borderRadius: 8,
        borderWidth: 1,
        borderColor: primary ? theme.colors.accent : theme.colors.border,
        backgroundColor: primary ? theme.colors.accent : "transparent",
        paddingHorizontal: 12,
        paddingVertical: 6,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text
        style={{
          color: primary ? theme.colors.accentForeground : theme.colors.foreground,
          fontSize: 12,
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderLeftWidth: 3,
        borderLeftColor: theme.colors.statusWarning,
        borderRadius: 10,
        backgroundColor: theme.colors.surface1,
        paddingHorizontal: compact ? 11 : 13,
        paddingVertical: 10,
        gap: 8,
      }}
    >
      {total > 1 ? (
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
          {index + 1} / {total}
        </Text>
      ) : null}
      <View style={{ gap: 6 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: compact ? 12.5 : 13, lineHeight: compact ? 18 : 19 }}>
          {q.question}
        </Text>
        {(q.options ?? []).map((option) => {
          const checked = (selected[q.header] ?? []).includes(option.label);
          return (
            <Pressable
              key={option.label}
              accessibilityRole="button"
              disabled={responding}
              onPress={() => pick(q, option.label)}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 8,
                paddingVertical: 3,
                opacity: responding ? 0.5 : 1,
              }}
            >
              <View
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: q.multiSelect ? 3 : 7,
                  borderWidth: 1.5,
                  borderColor: checked ? theme.colors.accent : theme.colors.foregroundMuted,
                  backgroundColor: checked ? theme.colors.accent : "transparent",
                  marginTop: 2,
                }}
              />
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: compact ? 12 : 12.5 }}>
                  {option.label}
                </Text>
                {option.description ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5, lineHeight: 17 }}>
                    {option.description}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
        {showOther ? (
          <TextInput
            style={{
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface2 ?? theme.colors.surface1,
              color: theme.colors.foreground,
              paddingHorizontal: 10,
              paddingVertical: 8,
              fontSize: 12,
            }}
            placeholder={t.questionOther}
            placeholderTextColor={theme.colors.foregroundMuted}
            editable={!responding}
            value={others[q.header] ?? ""}
            onChangeText={(value) => setOthers((prev) => ({ ...prev, [q.header]: value }))}
          />
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        {index > 0 ? navButton(t.questionPrev, () => setStep(index - 1), false, responding) : null}
        {!isLast ? navButton(t.questionNext, () => setStep(index + 1), false, responding) : null}
        {isLast ? navButton(t.questionSubmit, submit, true, responding || !hasValue) : null}
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          disabled={responding}
          onPress={() => onRespond({ behavior: "deny" })}
          style={{
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.colors.statusDanger,
            paddingHorizontal: 12,
            paddingVertical: 6,
            opacity: responding ? 0.5 : 1,
          }}
        >
          <Text style={{ color: theme.colors.statusDanger, fontSize: 12, fontWeight: "600" }}>
            {t.questionClose}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function PermissionBanner({
  permission,
  theme,
  compact,
  responding,
  onRespond,
}: {
  permission: PendingPermission;
  theme: PluginTheme;
  compact: boolean;
  responding: boolean;
  onRespond: PermissionRespond;
}) {
  const t = useT();
  const request = permission.request;

  if (request.kind === "question" && readQuestions(request.input).length > 0) {
    return (
      <QuestionForm
        permission={permission}
        theme={theme}
        compact={compact}
        responding={responding}
        onRespond={onRespond}
      />
    );
  }

  const detail = request.detail ?? {};
  const detailType = String((detail as { type?: unknown }).type ?? "");
  const detailLine =
    detailType === "shell"
      ? `$ ${String((detail as { command?: unknown }).command ?? "")}`
      : detailType === "read" || detailType === "edit" || detailType === "write"
        ? String((detail as { filePath?: unknown }).filePath ?? "")
        : "";

  const actions = request.actions ?? [];
  const buttons =
    actions.length > 0
      ? actions.map((action) => ({
          key: action.id,
          label: action.label,
          behavior: action.behavior,
          danger: action.variant === "danger" || action.behavior === "deny",
          selectedActionId: action.id,
        }))
      : [
          { key: "allow", label: t.allow, behavior: "allow" as const, danger: false, selectedActionId: undefined },
          { key: "deny", label: t.deny, behavior: "deny" as const, danger: true, selectedActionId: undefined },
        ];

  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderLeftWidth: 3,
        borderLeftColor: theme.colors.statusWarning,
        borderRadius: 10,
        backgroundColor: theme.colors.surface1,
        paddingHorizontal: compact ? 10 : 12,
        paddingVertical: 8,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ color: theme.colors.statusWarning, fontSize: 12.5, fontWeight: "600" }}>
          {t.permissionTitle}
        </Text>
        <View style={{ flex: 1 }} />
        {responding ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{t.processing}</Text>
        ) : null}
      </View>
      <Text style={{ color: theme.colors.foreground, fontSize: compact ? 12 : 12.5, lineHeight: compact ? 18 : 19 }}>
        {request.title ?? request.description ?? request.name ?? t.toolRequest}
      </Text>
      {detailLine ? (
        <Text
          selectable
          numberOfLines={3}
          style={{ fontFamily: "Menlo", color: theme.colors.foregroundMuted, fontSize: compact ? 11 : 11.5 }}
        >
          {detailLine}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {buttons.map((button) => (
          <Pressable
            key={button.key}
            accessibilityRole="button"
            disabled={responding}
            onPress={() =>
              onRespond({ behavior: button.behavior, selectedActionId: button.selectedActionId })
            }
            style={{
              borderRadius: 8,
              borderWidth: 1,
              borderColor: button.danger ? theme.colors.statusDanger : theme.colors.accent,
              backgroundColor: button.danger ? "transparent" : theme.colors.accent,
              paddingHorizontal: 12,
              paddingVertical: 5,
              opacity: responding ? 0.5 : 1,
            }}
          >
            <Text
              style={{
                color: button.danger ? theme.colors.statusDanger : theme.colors.accentForeground,
                fontSize: 12,
                fontWeight: "600",
              }}
            >
              {button.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 统一分发                                                             */
/* ------------------------------------------------------------------ */

export const TurnGroupItemView = memo(function TurnGroupItemView({
  item,
  theme,
  compact,
}: {
  item: TurnGroupItem;
  theme: PluginTheme;
  compact: boolean;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const toolSummary =
    item.toolItems.length > 0 ? t.toolGroupSummary(summarizeToolGroup(item.toolItems)) : "";
  const detail = [
    item.reasoningCount > 0 ? `${t.reasoning} ${item.reasoningCount}` : null,
    toolSummary || null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View>
      <DisclosureRow
        theme={theme}
        compact={compact}
        icon="Layers"
        label={detail || t.turnGroupWork}
        expanded={expanded}
        onPress={() => setExpanded((value) => !value)}
      >
        {item.items.map((child) => (
          <LiveItemView key={child.key} item={child} theme={theme} compact={compact} />
        ))}
      </DisclosureRow>
      <View
        style={{
          height: 1,
          marginTop: 6,
          marginHorizontal: 2,
          backgroundColor: theme.colors.border,
          opacity: 0.55,
        }}
      />
    </View>
  );
});

export function LiveItemView({
  item,
  theme,
  compact,
  threadId = null,
}: {
  item: TranscriptItem;
  theme: PluginTheme;
  compact: boolean;
  threadId?: string | null;
}) {
  switch (item.kind) {
    case "assistant":
      return <AssistantItemView item={item} theme={theme} compact={compact} />;
    case "reasoning":
      return <ReasoningItemView item={item} theme={theme} compact={compact} />;
    case "toolGroup":
      return <ToolGroupItemView item={item} theme={theme} compact={compact} />;
    case "turnGroup":
      return <TurnGroupItemView item={item} theme={theme} compact={compact} />;
    case "tool":
      return <ToolItemView item={item} theme={theme} compact={compact} />;
    case "todo":
      return <TodoItemView item={item} theme={theme} compact={compact} />;
    case "user":
      return <UserItemView item={item} theme={theme} compact={compact} threadId={threadId} />;
    case "notice":
      return <NoticeItemView item={item} theme={theme} compact={compact} />;
    case "error":
      return <ErrorItemView item={item} theme={theme} compact={compact} />;
    case "compaction":
      return <CompactionItemView item={item} theme={theme} compact={compact} />;
    default:
      return null;
  }
}

import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  threadsList,
  type ThreadRuntimeStatus,
  type ThreadView,
} from "../../shared/contracts";
import { agentFeatureValues } from "../../shared/controls";
import {
  onNewThreadRequest,
  onThreadFocusRequest,
  peekPendingThreadFocus,
  takePendingNewThread,
  takePendingThreadFocus,
} from "../panel-focus";
import { useLocale } from "../i18n";

export interface ThreadListState {
  threads: ThreadView[];
  selectedId: string | null | undefined;
  setSelectedId: Dispatch<SetStateAction<string | null | undefined>>;
  selected: ThreadView | null;
  running: boolean;
  statusOf(thread: ThreadView): ThreadRuntimeStatus;
  refresh(): Promise<ThreadView[] | null>;
}

export function useThreadList(
  agentId: string,
  onNewThreadIntent: () => void,
): ThreadListState {
  const paseo = usePaseo();
  const listRpc = useRpc(threadsList);
  const locale = useLocale();
  const [threads, setThreads] = useState<ThreadView[]>([]);
  const threadsRef = useRef<ThreadView[]>([]);
  const [threadStatuses, setThreadStatuses] = useState<Record<string, ThreadRuntimeStatus>>({});
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const newThreadIntentRef = useRef(0);
  const onNewThreadIntentRef = useRef(onNewThreadIntent);

  useEffect(() => {
    onNewThreadIntentRef.current = onNewThreadIntent;
  }, [onNewThreadIntent]);

  const refresh = useCallback(async (): Promise<ThreadView[] | null> => {
    try {
      const result = await listRpc({ mainAgentId: agentId, locale });
      setThreads(result.threads);
      setThreadStatuses(result.threadStatuses ?? {});
      setSelectedId((current) => {
        // null = 用户主动处于「新会话」状态（点了 +），刷新时绝不自动跳走。
        if (current === null) return null;
        if (current && result.threads.some((thread) => thread.id === current)) return current;
        // undefined（未决）或选中线程已失效：回落到第一个可用线程。
        return result.threads.find((thread) => thread.state === "open")?.id ?? undefined;
      });
      return result.threads;
    } catch {
      // daemon 暂不可用：保留现有列表
      return null;
    }
  }, [listRpc, agentId, locale]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  // agent_update 实时更新线程状态；线程列表元数据每 60 秒兜底刷新。
  useEffect(() => {
    const unsubscribe = paseo.agents.subscribe((update) => {
      if (update.kind === "remove") {
        const thread = threadsRef.current.find((entry) => entry.agentId === update.agentId);
        if (thread) {
          setThreadStatuses((current) =>
            current[thread.id] === "closed" ? current : { ...current, [thread.id]: "closed" },
          );
        }
        return;
      }
      const agent = update.agent;
      if (agent.labels?.sidekick !== "1" || agent.labels["sidekick.main"] !== agentId) return;
      const threadId = agent.labels["sidekick.thread"];
      if (!threadId) return;
      if (!threadsRef.current.some((thread) => thread.id === threadId)) {
        void refresh();
        return;
      }
      const status = agent.archivedAt ? "closed" : agent.status;
      setThreadStatuses((current) =>
        current[threadId] === status ? current : { ...current, [threadId]: status },
      );
      setThreads((current) =>
        current.map((thread) => {
          if (thread.id !== threadId) return thread;
          const metadata = agent.metadata ?? {};
          return {
            ...thread,
            title:
              typeof metadata["bytheway.title"] === "string"
                ? metadata["bytheway.title"]
                : thread.title,
            pinned:
              typeof metadata["bytheway.pinned"] === "boolean"
                ? metadata["bytheway.pinned"]
                : thread.pinned,
            model: agent.model ?? thread.model,
            modeId: agent.currentModeId ?? thread.modeId,
            thinkingOptionId: agent.thinkingOptionId ?? null,
            featureValues: agentFeatureValues(agent),
            state: agent.archivedAt ? "stopped" : thread.state,
            updatedAt: Date.now(),
          };
        }),
      );
    });
    return unsubscribe;
  }, [paseo, agentId, refresh]);

  // 命令创建/继续的线程：立即刷新列表并选中，不等 60s 轮询。
  // 覆盖两种场景：面板挂载时消费暂存请求；面板已打开时接收实时信号。
  useEffect(() => {
    let cancelled = false;
    let latestRequest = 0;

    const apply = async (threadId: string) => {
      const request = ++latestRequest;
      const intentVersion = newThreadIntentRef.current;
      let list = await refresh();
      if (cancelled || request !== latestRequest || intentVersion !== newThreadIntentRef.current) return;
      // 线程刚写入注册表时列表可能慢半拍，重试一次再放弃。
      if (!list?.some((thread) => thread.id === threadId)) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        if (cancelled || request !== latestRequest || intentVersion !== newThreadIntentRef.current) return;
        list = await refresh();
      }
      if (cancelled || request !== latestRequest || intentVersion !== newThreadIntentRef.current) return;
      if (!list?.some((thread) => thread.id === threadId)) return;
      setSelectedId(threadId);
      takePendingThreadFocus(agentId, threadId);
    };

    const initial = peekPendingThreadFocus(agentId);
    if (initial) void apply(initial);

    const unsubscribe = onThreadFocusRequest((request) => {
      if (request.mainAgentId !== agentId) return;
      void apply(request.threadId);
    });
    return () => {
      cancelled = true;
      latestRequest += 1;
      unsubscribe();
    };
  }, [agentId, refresh]);

  useEffect(() => {
    const enterNewThread = () => {
      newThreadIntentRef.current += 1;
      takePendingThreadFocus(agentId);
      setSelectedId(null);
      onNewThreadIntentRef.current();
    };
    if (takePendingNewThread(agentId)) enterNewThread();
    return onNewThreadRequest((mainAgentId) => {
      if (mainAgentId !== agentId) return;
      takePendingNewThread(mainAgentId);
      enterNewThread();
    });
  }, [agentId]);

  const selected = useMemo(
    () => threads.find((thread) => thread.id === selectedId) ?? null,
    [threads, selectedId],
  );

  /** 服务端权威的线程运行态（列表 RPC 轮询 + running 标记）。 */
  const statusOf = useCallback(
    (thread: ThreadView): ThreadRuntimeStatus =>
      threadStatuses[thread.id] ?? (thread.state === "open" ? "idle" : "closed"),
    [threadStatuses],
  );
  const running = selected ? statusOf(selected) === "running" : false;

  return { threads, selectedId, setSelectedId, selected, running, statusOf, refresh };
}

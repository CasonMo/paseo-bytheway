import type { FeatureValues, ThreadMode, ThreadState, ThreadView } from "./contracts";

/** Paseo timeline 的绝对游标；被动同步用它只取主会话新增内容。 */
export interface TimelineSyncCursor {
  epoch: string;
  seq: number;
}

/** 线程注册表持久化记录（与 ThreadView 同构，另含内部字段）。 */
export interface ThreadRecord {
  id: string;
  mainAgentId: string;
  workspaceId: string;
  agentId: string;
  title: string;
  mode: ThreadMode;
  fromProfile?: boolean;
  /** This host omits the agent from its directory. */
  timelineLookup?: boolean;
  provider: string;
  model: string;
  modeId: string | null;
  thinkingOptionId: string | null;
  featureValues: FeatureValues;
  state: ThreadState;
  stateReason: string | null;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  /** 被动同步模式的游标：主会话时间线已同步到的 epoch/seq。 */
  syncCursor: TimelineSyncCursor | null;
  /** 已注入 systemPrompt 的主会话概览版本；旧线程为 0，下次续聊补一次概览附件。 */
  contextBriefVersion?: number;
  /** 最近一次客户端请求使用的 App locale；供权限钩子等无请求上下文的场景选择文案。 */
  locale?: string;
}

export type { FeatureValues, ThreadMode, ThreadState, ThreadView };

export function toThreadView(record: ThreadRecord): ThreadView {
  const {
    locale: _locale,
    timelineLookup: _timelineLookup,
    syncCursor: _syncCursor,
    contextBriefVersion: _contextBriefVersion,
    ...view
  } = record;
  return view;
}

import { THREAD_TITLE_PREFIX } from "../shared/thread-title";

export type PromptLocale = "zh" | "en";

/** Agent 文案跟随发起请求的 App locale：中文用中文，其余语言回退英文。 */
export function resolvePromptLocale(locale?: string | null): PromptLocale {
  const language = (locale ?? "").trim().toLowerCase().split(/[-_]/)[0];
  return language === "zh" ? "zh" : "en";
}

export interface PromptCopy {
  userRole: string;
  assistantRole: string;
  toolFailed: string;
  toolCanceled: string;
  toolHasResults: string;
  snapshotHeader: (generatedAt: string, passive: boolean) => string;
  recentMessagesHeading: string;
  recentActionsHeading: string;
  snapshotEmpty: string;
  incrementHeader: (generatedAt: string) => string;
  newActionsHeading: string;
  briefHeader: string;
  mainAgentLabel: string;
  mainTitleLabel: string;
  workingDirectoryLabel: string;
  latestUserMessageLabel: string;
  systemIntro: string;
  systemContext: (mainAgentId: string, toolsAvailable: boolean, passive: boolean) => string;
  systemModeAsk: string;
  systemModeProvider: string;
  systemModeWork: string;
  systemClosing: string;
  permissionDeniedAll: string;
  permissionTimeout: string;
  continuationPrompt: (seedAgentId: string) => string;
  previousThreadSummary: string;
  continuationSummarySuffix: string;
  rebuildPrompt: (oldAgentId: string) => string;
  rebuiltThreadSummary: string;
  rebuiltSummarySuffix: string;
  emptyRebuildSummary: string;
  emptyRebuildWait: string;
  titlePrefix: string;
  titleHelperTitle: string;
  cancelHelperTitle: string;
  titlePrompt: (question: string) => string;
  titleMaxChars: number;
  cancelHelperPrompt: (agentId: string) => string;
}

const ZH_PROMPTS: PromptCopy = {
  userRole: "用户",
  assistantRole: "助手",
  toolFailed: "（失败）",
  toolCanceled: "（取消）",
  toolHasResults: "（有结果）",
  snapshotHeader: (generatedAt, passive) =>
    `以下为主会话的最近上下文快照（生成于 ${generatedAt}）。${
      passive
        ? "本线程处于被动同步模式：后续主会话有新的进展时，系统会自动在消息中附上增量更新。"
        : "如需主会话的最新进展，请调用 get_agent_activity 工具按需查询。"
    }`,
  recentMessagesHeading: "### 最近消息",
  recentActionsHeading: "### 最近动作",
  snapshotEmpty: "（主会话暂无可用记录，请直接根据问题回答。）",
  incrementHeader: (generatedAt) =>
    `以下为主会话的新进展（增量更新，生成于 ${generatedAt}）。`,
  newActionsHeading: "### 新动作",
  briefHeader: "以下为主会话概览（用于理解用户所说的“这个项目 / 这里 / 当前方案”）。",
  mainAgentLabel: "- 主会话 agent:",
  mainTitleLabel: "- 主会话标题:",
  workingDirectoryLabel: "- 工作目录:",
  latestUserMessageLabel: "- 最近用户消息:",
  systemIntro:
    "你是 Paseo「侧聊（ByTheWay）」会话：用户在自己的主会话之外向你提出旁路问题或小任务；你的回答只展示给用户，不会自动写入主会话。",
  systemContext: (mainAgentId, toolsAvailable, passive) => {
    if (toolsAvailable) {
      return `Source agent id: ${mainAgentId}\n每次收到用户消息，先读 systemPrompt 中的主会话概览，再调用 MCP 工具 get_agent_activity（agent id: ${mainAgentId}）读取该主会话的最新消息与活动，再结合当前侧聊历史回答；需要状态时用 get_agent_status。用户说“这个项目 / 这里 / 当前方案”时，优先依据主会话概览、上下文附件和 get_agent_activity，不要根据 cwd 猜测。如果工具不可用或调用失败，明确说明并使用已有上下文回答，不要编造。`;
    }
    if (passive) {
      return `Source agent id: ${mainAgentId}\n主会话概览在本 system prompt 中；首轮与后续主会话快照由系统以附件形式同步给你（被动同步模式），最近进展以附件为准。`;
    }
    return `Source agent id: ${mainAgentId}\n主会话概览在本 system prompt 中；回答时如缺少主会话信息，请明确说明而不猜测。`;
  },
  systemModeAsk:
    "你处于只读建议模式：不要修改文件、不要执行有副作用的命令；可以读取文件与搜索，用于给出准确的回答。",
  systemModeProvider: "遵循当前 Paseo provider mode 的权限约束；不要尝试绕过该模式的限制。",
  systemModeWork: "你可以执行任务所需的操作；保持改动最小、聚焦，不做无关重构。",
  systemClosing: "回答保持聚焦、简洁、结构清晰，使用与用户问题相同的语言。",
  permissionDeniedAll: "侧聊权限策略为全部拒绝（可在设置中调整）",
  permissionTimeout: "侧聊权限请求超时未处理，已自动拒绝（可在面板重新发起）",
  continuationPrompt: (seedAgentId) =>
    `这是一条接续的侧聊线程（用户更换了模型或模式）。请先调用 MCP 工具 get_agent_activity 读取 agent ${seedAgentId} 的最近活动，了解先前对话的结论与语气，然后处理：`,
  previousThreadSummary: "以下为前一条侧聊线程的历史摘要",
  continuationSummarySuffix: "（接续用）：",
  rebuildPrompt: (oldAgentId) =>
    `这是一条被重建的侧聊线程。请先调用 MCP 工具 get_agent_activity 读取 agent ${oldAgentId} 的最近活动，了解该线程此前的问答与结论，继承其上下文与语气。然后继续处理：`,
  rebuiltThreadSummary: "以下为该侧聊线程被重建前的历史摘要",
  rebuiltSummarySuffix: "（可能不完整）：",
  emptyRebuildSummary: "（请简短总结此前的结论，然后等待用户的下一个问题。）",
  emptyRebuildWait: "（请等待用户的下一个问题。）",
  titlePrefix: THREAD_TITLE_PREFIX.zh,
  titleHelperTitle: "[侧聊·命名]",
  cancelHelperTitle: "[侧聊·取消辅助]",
  titlePrompt: (question) =>
    `为下面这条侧聊问题生成一个简短的中文标题（4~10 个汉字或等长短语，不要标点、不要引号，只输出标题本身）：\n\n${question}`,
  titleMaxChars: 30,
  cancelHelperPrompt: (agentId) =>
    `请调用 MCP 工具 cancel_agent，参数 agentId=${agentId}，中止该 agent 的当前运行。成功后回复 done；如果工具不可用请回复 tool-unavailable。`,
};

const EN_PROMPTS: PromptCopy = {
  userRole: "User",
  assistantRole: "Assistant",
  toolFailed: " (failed)",
  toolCanceled: " (canceled)",
  toolHasResults: " (results)",
  snapshotHeader: (generatedAt, passive) =>
    `Recent main-session context snapshot (generated at ${generatedAt}). ${
      passive
        ? "This thread uses passive sync: new main-session progress will be attached to messages automatically."
        : "Call the get_agent_activity tool when you need the latest main-session progress."
    }`,
  recentMessagesHeading: "### Recent messages",
  recentActionsHeading: "### Recent actions",
  snapshotEmpty: "(No main-session history is available; answer the question directly.)",
  incrementHeader: (generatedAt) =>
    `New main-session progress (incremental update, generated at ${generatedAt}).`,
  newActionsHeading: "### New actions",
  briefHeader:
    'Main session overview (use this to understand references like "this project", "here", or "the current plan").',
  mainAgentLabel: "- Main agent:",
  mainTitleLabel: "- Main session title:",
  workingDirectoryLabel: "- Working directory:",
  latestUserMessageLabel: "- Latest user message:",
  systemIntro:
    'You are a Paseo "ByTheWay" side-chat session: the user is asking a side question or giving a small task outside their main session. Your answer is shown only to the user and is not written into the main session automatically.',
  systemContext: (mainAgentId, toolsAvailable, passive) => {
    if (toolsAvailable) {
      return `Source agent id: ${mainAgentId}\nOn every user message, first read the main-session overview in this system prompt, then call the MCP tool get_agent_activity (agent id: ${mainAgentId}) to read the latest main-session messages and activity, and answer using the current side-chat history. Use get_agent_status when status is needed. When the user says "this project", "here", or "the current plan", rely on the main-session overview, context attachments, and get_agent_activity instead of guessing from cwd. If a tool is unavailable or fails, say so explicitly and answer from the available context without inventing details.`;
    }
    if (passive) {
      return `Source agent id: ${mainAgentId}\nThe main-session overview is in this system prompt; initial and subsequent main-session snapshots are attached by the system (passive sync mode), and the attachments are the source of truth for recent progress.`;
    }
    return `Source agent id: ${mainAgentId}\nThe main-session overview is in this system prompt; if main-session information is missing, say so explicitly instead of guessing.`;
  },
  systemModeAsk:
    "You are in read-only advice mode: do not modify files or run commands with side effects; you may read files and search to give an accurate answer.",
  systemModeProvider:
    "Follow the permission constraints of the current Paseo provider mode; do not attempt to bypass them.",
  systemModeWork:
    "You may perform the operations needed for the task; keep changes minimal and focused, and do not perform unrelated refactoring.",
  systemClosing:
    "Keep answers focused, concise, and clearly structured, and answer in the same language as the user's question.",
  permissionDeniedAll:
    "The side-chat permission policy is set to deny all (you can adjust this in settings).",
  permissionTimeout:
    "The side-chat permission request timed out and was denied automatically (you can retry from the panel).",
  continuationPrompt: (seedAgentId) =>
    `This is a continued side-chat thread (the user changed the model or mode). First call the MCP tool get_agent_activity for agent ${seedAgentId} to read its recent activity and understand the previous conversation's conclusions and tone, then handle:`,
  previousThreadSummary: "Previous side-chat thread summary",
  continuationSummarySuffix: " (for continuation):",
  rebuildPrompt: (oldAgentId) =>
    `This is a rebuilt side-chat thread. First call the MCP tool get_agent_activity for agent ${oldAgentId} to read its recent activity, understand this thread's previous questions and conclusions, and carry over its context and tone. Then continue with:`,
  rebuiltThreadSummary: "Side-chat history summary before rebuild",
  rebuiltSummarySuffix: " (may be incomplete):",
  emptyRebuildSummary:
    "(Briefly summarize the previous conclusions, then wait for the user's next question.)",
  emptyRebuildWait: "(Wait for the user's next question.)",
  titlePrefix: THREAD_TITLE_PREFIX.en,
  titleHelperTitle: "[ByTheWay·Title]",
  cancelHelperTitle: "[ByTheWay·Cancel]",
  titlePrompt: (question) =>
    `Generate a short English title for the side-chat question below (4-10 words; no punctuation, no quotes; output only the title itself):\n\n${question}`,
  titleMaxChars: 60,
  cancelHelperPrompt: (agentId) =>
    `Call the MCP tool cancel_agent with agentId=${agentId} to stop the current run of that agent. Reply done on success, or tool-unavailable if the tool is unavailable.`,
};

export function promptCopy(locale?: string | null): PromptCopy {
  return resolvePromptLocale(locale) === "zh" ? ZH_PROMPTS : EN_PROMPTS;
}

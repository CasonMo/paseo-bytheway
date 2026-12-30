# ByTheWay 侧聊（paseo-bytheway）

ByTheWay 将主会话的上下文带入多个独立侧聊，让你在任意 Paseo 工作区与不同的 AI 助手并行探索思路、比较方案、推进任务，而不打断主线。

ByTheWay brings the context of your main Paseo session into independent side chats, so you can explore ideas, compare approaches, and run tasks in parallel with different AI agents without interrupting the main conversation.

## 功能

- **AgentChat 会话**：侧聊会话固定由宿主 `AgentChat` 渲染，Gen-UI 的 `ui` 块、工具卡片、diff、审批与 agent tab 一致；插件只保留自己的输入框（模型/思考/Mode/Feature、附件、排队发送、stop）以及输入框上方的 Subagent/后台任务胶囊。“主会话”胶囊已移除，AgentChat 自带父代理入口。
- **图片回显**：面板发送的图片除走 Paseo 原生图片通道给模型外，还会由插件进程统一追加右对齐的小缩略图气泡，Web/iPad 等所有客户端都能看到；点缩略图会在插件内全屏预览。大图会先缩略并限制体积，队列中的图片也会在真正发送时补回显。
- **队列管理**：按 `⌘/Ctrl+Enter` 排队。侧聊空闲时立即发送队首消息；运行中则等当前回答结束，同时提交多条也每轮只发一条。只有仍在等待的消息才显示排队提示。若立即发送受并发上限阻止，输入框会保留草稿并提示原因。点开排队数量可查看、撤回或立即发送。
- **实时线程目录**：订阅 Paseo 的 agent_update 实时刷新线程状态；列表元数据每 60 秒兜底刷新，服务端用 `agents.list` 批量查询，对列表中缺失的会话单独核对状态；续聊发送后直接依赖 agent_update 增量更新，不再等待额外的全量列表刷新；workspace badge 用共享客户端订阅，不再轮询 `threadsSummary`；线程菜单支持置顶/取消置顶，置顶项始终排在最前。
- **线程化**：支持未关联项目的工作区，侧聊与主会话共用工作区。`/btw` 续聊、`/btw-new` 新开；新线程默认继承主会话原有 Mode/思考/Features；`/fork` 克隆当前会话。
- **Subagent 管理**：当前侧聊 agent 派生的 Paseo 子 agent 与 provider 原生 subagent 统一显示在输入框上方的浮动胶囊里；没有 subagent 时整块隐藏，有运行中的 subagent 时显示实时数量。点开可查看状态、打开详情、分离或归档 Paseo 子 agent，并可批量归档已完成项；provider 原生 subagent 仅支持查看。
- **上下文**：systemPrompt 始终写入主会话概览（标题、目录、最近用户消息）与 source agent id，并要求每条用户消息优先调用 `get_agent_activity` 读取最新进展；首轮历史快照作为可见的 `main-session-context.md` 附件发送。工具不可用时降级为被动增量同步：按 timeline 的 `{epoch, seq}` 游标只补主会话新增内容，发送成功后才推进游标。发送给侧聊 agent 的 systemPrompt、上下文快照/增量、接续/重建说明、取消辅助提示、权限拒绝提示与 AI 标题提示跟随 Paseo App 语言：`zh` 使用中文，其余语言回退英文；新线程标题前缀相应为 `[侧聊]` 或 `[ByTheWay]`（展示时自动剥离）。
- **图片/文件附件**：输入框回形针按钮选择图片或文件，桌面端也可直接从剪贴板粘贴图片/文件；图片走 Paseo 原生图片通道直达模型，并由插件 timeline 缩略图回显；其它文件落盘到插件数据目录后以路径引用（侧聊 agent 用文件工具读取）。最多 8 个、单文件 ≤ 10MB、合计 ≤ 20MB；可以不输文字只发附件。选择/粘贴目前仅桌面（web）端支持，移动端照常发文本。
- **转录零落盘**：Paseo agent 转录是唯一数据源；插件只持久化线程注册表、模型配置记忆与非图片附件副本（按 线程/消息 分组于 `~/.paseo/plugin-data/paseo-bytheway/uploads/`），不复制问答正文；删除线程时清理其附件，未知线程的遗留目录 14 天后自动清扫。
- **权限处理**：跟随主会话时，新线程继承主会话的 Mode、思考档与 provider features（如 opencode `auto_accept`），权限默认与主会话一致；插件权限策略与超时仍在 server 端生效，审批 UI 由 AgentChat 在会话内展示。
- **停止**：先尝试 MCP 辅助取消，5 秒未生效自动提示「打开标签页停止」。
- **后台任务**：输入框上方显示侧聊 agent 的 background work，可一键停止；打断后的旧工具不会看起来永远卡在 running。
- **入口可见**：工作区侧栏显示侧聊数量；已有和新建主会话的输入框上方都有「侧聊」按钮，无需刷新客户端。
- **键盘适配**：iOS、Android 原生应用与触屏 Web 端弹出软键盘时，输入区自动移到键盘上方，收起后复原。Android 上由 Paseo 调整会话位置，消息可在标签栏与输入区之间滚动；输入框保留原生视图层级，首次点击即可在侧聊中输入，不会把文字写进主聊天草稿。发送快捷键由设置统一控制，发送按钮始终可发送。
- **运行中**：按钮互斥——回答中只显示「停止」，空闲时只显示「发送」；发送快捷键由设置统一控制（默认 `Shift+Enter` 发送、`Enter` 换行；可选 `Enter` 发送、`Shift+Enter` 换行），`⌘/Ctrl+Enter` 排队，发送按钮始终可发送；输入区上方显示排队数量。
- **通知**：侧聊在后台完成/失败，或等待工具权限时发送系统通知；点击通知直接打开对应侧聊线程（可在设置关闭）。
- **模型切换**：新建侧聊可跨 Provider 选模型；已有线程仅支持同一 Provider 内**原地**切换模型（会话保持连续，provider 创建时固定）。切换直接走 Paseo 0.20 的 composer/agent 控制接口，毫秒级生效，不再等待辅助 agent。
- **Paseo Agent Profile**：新建侧聊时，在模型旁或「模型与运行设置」中选择 Profile，带入已保存的模型、Mode、思考档、功能项和系统提示词。发送前可调整运行参数。插件设置中的「默认 Profile」优先于默认模型，手动选模型或「跟随主会话」可覆盖这一次选择。
- **模型配置记忆**：默认开启。Profile 线程独立于模型配置记忆。按 `provider/model` 记住用户实际使用过的 Mode、思考档和 Features；下次选到同一模型自动恢复，不同模型互不影响。可在设置中关闭。以「发送/重建成功后实际生效的值」为准，选择「跟随主会话」不会套用模型记忆。
- **Provider 原生控制**：不再用 Chat/Build 归组，而是动态读取 Paseo 的 modes、thinkingOptions 和 features。Codex、Claude、OpenCode、Pi、Qoder 等 provider 返回什么，侧聊就显示什么；没有对应能力的 provider 自动隐藏控件。宽度够时控件平铺在输入框内底排，宽度不够时只保留模型和发送，点模型打开“模型与运行设置”弹层。
- **思考模式**：输入区「思考」按钮默认跟随主会话；同模型时继承主会话当前思考档，换模型时使用目标模型默认档。已有线程原地切换，subagent ID 不变。
- **体验**：AI 线程标题（可配置标题模型，提示词跟随 App 语言）、手动重命名、线程标签 ✕ 一键关闭归档、线程列表一键复制 Agent ID、状态圆点、Tab 线程切换、AgentChat 自带贴底滚动、右上角「提 Issue / 提功能」、界面跟随 Paseo App 语言（简体中文、英语、日语、韩语）、更新横幅；发送快捷键可在设置中选择 `Enter` 或 `Shift+Enter`，所有端统一，发送按钮始终可发送。
- **侧聊设置**：点击齿轮或「更多操作 → 设置」直接在面板内调整配置，关闭后返回原草稿；可配置所有端统一的发送快捷键（`Enter` / `Shift+Enter`）。读取失败或等待超过 8 秒时可点「重试」。
- **响应式 UI**：顶栏为每个打开的侧聊保留一个标签，高亮当前会话。点击标签切换会话，标签过多时可横向滑动。加号始终可见，窄屏下打开标签页、会话列表、Issue 和设置收进“…”菜单；图标按钮支持 hover tooltip。

## 命令

| 命令 | 行为 |
|---|---|
| `/btw <问题>` | 继续当前侧聊线程（无则按默认 Profile 或默认模型新开），并打开面板；不带问题时仅打开面板 |
| `/btw-new [问题]` | 按默认 Profile 或默认模型新开侧聊。不带问题时进入草稿，可选 Profile 或直接选模型 |
| `/fork [提示词]` | 克隆当前会话转录为新并行 agent |

> `/btw` / `/btw-new` 目前只接收文本参数。Paseo 还没有把主输入框的图片/附件透传给 slash command，所以带图创建侧聊请打开侧聊面板，用回形针或剪贴板添加。

命令创建或续聊线程后，面板会立即刷新并选中对应线程。也可以从 Command Center 打开「ByTheWay 侧聊」面板或「ByTheWay 设置」。

## 开发

```bash
npm install
npm run typecheck   # TypeScript
npm test            # vitest（侧聊按钮注册与清理 / 文案与提示词本地化 / Profile 选择与隔离 / 设置 / 上下文游标 / 附件 / 线程生命周期 / 空闲与忙碌时的队列派发 / 后台任务）
npm run smoke       # 端到端：直连本地 daemon（优先使用本机凭据，默认本机端点也支持环境中的 PASEO_PASSWORD）
npm run busy-behavior-check  # 运行中发送：busy→queue 当前轮结束后发送（需本地 daemon）
npm run thinking-switch-check # 校验同一 subagent 的思考档真实切换（需本地 daemon）
npm run provider-controls-check # 校验动态 mode/feature 原地切换（需本地 daemon）

paseo plugin install /path/to/paseo-bytheway
paseo plugin reload paseo-bytheway
paseo plugin logs paseo-bytheway
```

- Profile 由 daemon 通过 `paseo.config.get()` 读取。列表 RPC 只返回选择器字段，发送时校验 Profile 版本并合并用户调整的参数。系统提示词仅在创建时与侧聊指令合并。
- 功能、设置与数据访问说明见 `OVERVIEW.md`
- 仓库工作规则见 `AGENTS.md`

## 架构速览

```
Panel (client) ── RPC（创建/发送/归档/重建…）──▶ Daemon 插件（注册表 / 上下文 / 清扫）
     │                                                      │
     └── AgentChat（宿主 timeline 渲染 / Gen-UI / 审批）◀── 侧聊 Agent（labels: sidekick=1）
```

- 会话由宿主 AgentChat 渲染；输入、上下文与线程变更走 daemon RPC；
- Subagent 列表由 Paseo 子 agent 快照与 `agent.provider_subagents.update` 事件合并而来；
- 模型配置记忆保存在 `model-configs.json`（只含 Mode / 思考档 / Features 等控制项，不含对话内容），最多保留最近 50 个模型；
- 已有线程的模型/思考/Mode/Features 切换由面板直接调用 Paseo composer 控制接口；AI 标题与实验性取消使用 `background: true` 的临时 helper，不会出现在默认列表、tab 或通知里；
- 线程标题、置顶和被动同步游标写入 Paseo agent metadata；插件数据丢失时可从 agent 侧恢复。
- 上下文模式：`linked`（默认，agent id 直连）/ `passive`（被动增量同步）/ 快照关闭。

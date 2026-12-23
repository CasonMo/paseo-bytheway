# ByTheWay 侧聊

在 Paseo 的任意 agent 会话旁开一条侧聊：提问或做小任务，主会话的转录完全不受打扰。

## 它是怎么工作的

侧聊 agent 与主会话共用工作区，也支持未关联项目的工作区。

- 从面板或 `/btw` 等命令发起后，插件在 daemon 侧读取主会话概览（标题、目录、最近用户消息）并写入 side agent 的 systemPrompt；首轮历史快照作为 `main-session-context.md` 附件随首条消息发送，然后把问题发给该 agent；
- 发送给侧聊 agent 的 systemPrompt、上下文快照与增量、工具动作摘要、接续/重建说明、取消辅助提示、权限拒绝提示和 AI 标题提示跟随 Paseo App 语言：`zh` 使用中文，其余语言回退英文；新线程标题前缀相应为 `[侧聊]` 或 `[ByTheWay]`（面板展示时自动剥离）；
- 宿主 `AgentChat` 实时渲染侧聊 agent 的时间线（文本、思考、工具调用、待办、权限、Gen-UI），插件在下方保留自己的输入框；
- 当前侧聊 agent 派生出的 Paseo 子 agent 与 provider 原生 subagent 会合并显示在输入框上方；没有子线程时不显示；
- 面板发送的图片会由插件进程统一追加一个右对齐的小缩略图气泡，作为 AgentChat 暂不渲染用户图片时的可见回显；追加发生在服务端，Web/iPad 等客户端都能看到，点击缩略图可在插件内全屏预览，排队消息也会在真正发送时补回显；
- 默认「agent 直连」上下文：侧聊 agent 通过 Paseo 内置工具按需读取主会话的最新进展；工具不可用时自动降级为被动同步（每条消息附带增量上下文）；
- 转录本身保存在 Paseo 自己的 agent 时间线里；插件只在本机保留线程注册表（线程 id、标题、状态等元数据）与模型配置记忆，不复制问答内容。

## 使用

- `/btw <问题>`：继续当前侧聊线程（没有则新开）；不带问题时只打开面板、不创建线程；`/btw-new [问题]`：新开一条，不带问题时打开面板并进入新线程草稿，可先选 Profile 或模型；
- `/btw` / `/btw-new` 目前只接收文本参数；Paseo 尚未把主输入框的图片/附件透传给 slash command，图片或文件请从侧聊面板用回形针/剪贴板添加；
- 命令创建或续聊线程后，面板会立即刷新并选中对应线程，不再等待列表轮询；
- 输入区动态显示 `模型 / 思考 / Mode / Features`：Mode 来自 `listModes`，功能项来自 `listFeatures`，思考档来自模型目录。没有对应能力的 provider 自动隐藏控件；宽度够时控件平铺在输入框底排，宽度不够时只保留模型和发送，点模型打开“模型与运行设置”弹层；
- **Profile**：点「+」或使用 `/btw-new`，在模型旁选择当前主机保存的 Agent Profile。窄屏下点模型打开「模型与运行设置」。可在发送前调整 Mode、思考档和功能项。直接选择模型或「跟随主会话」可退出 Profile。Profile 线程独立于模型配置记忆。
- **模型配置记忆默认开启**：每次发送或重建成功后，按 `provider/model` 记住实际生效的 Mode、思考档和 Features；下次在模型选择器中选到同一模型时自动恢复。不同模型互不影响；选择「跟随主会话」不会套用模型记忆。可在设置中关闭；
- 输入框上方的 **Subagent** 浮动胶囊显示当前侧聊线程的子线程数量与运行状态：点开可打开详情；Paseo 子 agent 可分离或归档，已完成的 subagent 可批量归档；provider 原生 subagent 仅支持查看；
- 线程目录订阅 Paseo agent 更新实时刷新，列表元数据每 60 秒兜底；服务端批量读取 agent，避免逐线程 refresh；续聊发送后直接依赖实时更新，不再等待额外的全量列表刷新；
- 输入框上方显示侧聊 agent 的 **后台任务**，可一键停止；workspace 侧栏行显示侧聊数量 badge，每个主 agent 的 composer 旁有「侧聊」入口；
- 输入框上方显示 **排队消息**数量；点开可查看、撤回或立即发送；运行中也可以点「排队发送」；
- 排队消息由插件串行派发：当前回答结束后一次只发一条，避免宿主 queue 把多条合并到同一轮；队列只存在于 daemon 内存，重启后不保留；
- 未选择 Profile 时，新线程默认跟随主会话的 mode、thinking 和 feature 值；模型/provider 不一致时使用目标 provider/model 默认值；
- 已有线程切换模型、Mode、思考档或功能项会通过 Paseo 0.20 的 composer/agent 控制接口原地更新对应 subagent，毫秒级生效，不更换 agent；
- `/fork [提示词]`：把当前会话转录克隆为一个新的并行会话；
- Command Center 可打开「ByTheWay 侧聊」面板与设置页；
- 线程下拉列表可一键复制该线程的 Agent ID（用于把 agent 交给其它工具）；
- 线程菜单可置顶/取消置顶；置顶线程始终排在线程列表最前，并写入 agent metadata，可在插件数据丢失后恢复；
- 每个打开的线程都有独立标签，当前线程高亮。点击标签切换线程，点击 ✕ 归档。标签过多时可横向滑动，加号始终可见。
- 带问题创建时首条侧聊消息就是用户问题；空问题重建会发送一条简短占位提示。主会话概览和接续/重建说明放在 side agent 的 systemPrompt 里；首轮历史快照作为 `main-session-context.md` 附件显示在 AgentChat 会话中；
- 右上角提供本仓库的 GitHub Issue 入口（「提 Issue / 提功能」）——仅在你点击时经系统浏览器打开；桌面端图标按钮支持 hover tooltip；
- 发送快捷键在设置中统一配置并应用于所有端：选择 Shift+Enter（默认，Enter 换行）时 Shift+Enter 发送；选择 Enter 时 Shift+Enter 换行。发送按钮始终可发送，⌘/Ctrl+Enter 排队；
- **附件**：回形针按钮可选择图片或文件，桌面端也可直接从剪贴板粘贴图片/文件。图片走 Paseo 原生图片通道直达模型，并由插件 timeline 缩略图回显；其它文件落盘到插件数据目录后以路径引用，由侧聊 agent 用自己的文件工具读取（与 Paseo 主输入框一致）。每条消息最多 8 个附件、单文件 ≤ 10MB、合计 ≤ 20MB；可以不输文字只发附件。选择/粘贴附件目前仅桌面（web）端支持；
- 回答中输入框按钮只显示「停止」（空闲时只显示「发送」）；发送快捷键遵循设置，⌘/Ctrl+Enter 排队，输入区上方实时显示排队数量；
- 会话固定由宿主 `AgentChat` 渲染：Gen-UI 块、工具卡片、diff、审批、附件都与 agent tab 一致；插件保留自己的输入框（模型/思考/Mode/Feature、附件、排队、stop）和输入框上方的 Subagent/后台任务胶囊。“主会话”胶囊已移除，AgentChat 自带父代理入口；界面、命令说明和设置跟随 Paseo App 语言，支持简体中文、英语、日语和韩语，其他语言回退到英语；发送给侧聊 Agent 的提示词和 AI 标题也跟随 App 语言（`zh` 用中文，其余语言用英文）。
- 面板顶部会提示 GitHub main 上是否有新版本及所需 Paseo 版本（需在终端执行 `paseo plugin update paseo-bytheway`）。

## 设置

在侧聊面板点击齿轮或「更多操作 → 设置」即可调整配置。关闭设置后回到原草稿。读取失败或等待超过 8 秒时可重试。也可从 Paseo 设置 → 插件 → ByTheWay 侧聊进入。

- 默认 Profile 适用于面板、`/btw-new` 和 `/btw` 创建的新线程。选择「使用默认模型」即可清除。Profile 未指定模型时，同一提供方沿用主会话模型，其他情况选择提供方默认模型或首个可用模型。已删除或变更的配置需要重新选择。续聊和重建沿用线程运行设置，Profile 系统提示词仅用于初次创建。
- 默认模型（跟随主会话或指定 provider/model）；Mode、思考档和 provider features 由当前 provider/model 动态提供，新线程默认跟随主会话或 provider 默认值
- 记住模型配置（默认开启）：按模型恢复上次实际使用的 Mode、思考档和 Features
- 新建线程可跨 Provider 选择模型；已有线程仅支持同一 Provider 内原地切换模型（会话保持连续）
- 首轮快照深度、动作摘要开关、上下文兜底开关
- 挂到主会话（侧聊 agent 作为子 agent）
- AI 线程标题开关与标题生成模型
- 发送快捷键（所有端统一）：Shift+Enter（默认，Enter 换行）/ Enter（Shift+Enter 换行）；发送按钮始终可发送，⌘/Ctrl+Enter 排队
- 运行中发送默认行为（用于非输入框入口）：打断（默认）/ 排队
- 完成/失败通知、权限等待通知
- 权限策略（跟随主会话 / 询问+超时自动拒绝 / 自动放行只读 / 全部拒绝）
- 总并发上限与实验性取消开关

无需账号或额外密钥：插件复用 Paseo 已配置的 agent provider。要求 Paseo 0.20.2 或更高版本；daemon 可运行在 Paseo 支持的任意平台，界面在桌面、Web 与移动端可用。iOS、Android 原生应用与触屏 Web 端弹出软键盘时，输入区会自动上抬避开键盘。Android 上由 Paseo 移动会话，ByTheWay 移动自己的输入框而不改变原生输入框的父视图，首次点击即可保持侧聊焦点，消息可在标签栏与输入区之间滚动。

## 数据与权限

- 插件从当前主机的 daemon 读取 Agent Profile，默认设置仅保存所选 ID。Profile 的系统提示词与侧聊指令一并发送给所选提供方，路由备注仅留在主机配置中。线程注册表用标记区分 Profile 线程，系统提示词由 Paseo 管理。
- 读取：通过本机 Paseo daemon 读取主会话与侧聊 agent 的时间线（用于组装上下文与界面展示）。当会话目录缺少对应记录时，插件请求一条时间线记录，用随附的 agent 快照核对工作区和会话状态。插件还会读取侧聊 agent 的子 agent 元数据与 provider subagent 状态事件（用于输入框上方的 Subagent 管理）；
- 写入：仅写本机插件数据目录 `~/.paseo/plugin-data/paseo-bytheway/`（线程注册表、模型配置记忆，以及你上传的非图片附件副本——图片走 Paseo 原生 images 通道、不落盘——按 `uploads/<threadId>/<messageId>/` 分组；模型配置记忆只含 Mode / 思考档 / Features 控制项，不含对话内容，最多保留最近 50 个模型）。删除线程时清理其附件目录；只有注册表中已不存在的线程遗留目录会在 14 天后自动清扫；
- 网络：侧聊消息中的远程图片由客户端直接从其 HTTP(S) 地址加载，图片所在站点会收到该请求与客户端的网络地址；侧聊的提问、上下文、附件与工具结果会发送给你配置的模型提供方；面板打开时会向 `raw.githubusercontent.com` 读取本插件 main 分支的 `package.json` / `paseo-plugin.json` 以检查更新（仅版本号，不上传任何会话数据）；面板底部的反馈入口仅在你点击时经系统浏览器打开本仓库的 GitHub Issue 页面。
- 权限：使用 Profile 时，所选 Mode 与功能项决定侧聊权限，未填写的参数使用提供方默认值。跟随主会话时，侧聊 agent 创建时继承主会话的 Mode、思考档与 provider features（如 opencode 的 auto_accept），权限行为默认与主会话一致。审批 UI 由宿主 AgentChat 在会话内渲染。默认策略为「跟随主会话」，Paseo 按侧聊的实际配置处理审批；可选插件策略包括自动放行只读、全部拒绝、或无人处理时按设置分级超时自动拒绝；
- 停止：优先通过 Paseo 工具请求取消；未生效时提示在原生标签页中停止。

## 已知限制

- 线程绑定创建它的 daemon 与主会话；主会话被归档后线程标记为已停止，可「重建并继续」；
- 线程标题、置顶和被动同步游标写入 agent metadata；插件数据丢失时会从 agent 侧恢复；旧版本没有 metadata 的历史线程仍以注册表为准；
- 已有线程在同一 Provider 内原地切换模型（Provider 在创建线程时固定，需要其它 Provider 请新开线程）；Mode、思考档和 features 切换同样原地生效，直接调用 Paseo 0.20 的 composer/agent 控制接口，并刷新同一个 subagent 的快照确认实际值；任何切换失败时消息不会发出，面板会显示原因；
- AI 标题生成与实验性取消会短暂创建一个 `background: true` 的辅助 agent（用后即自动归档，不会出现在默认列表、tab、父 subagent track 或通知中）；
- 同一时刻运行中的侧聊受并发上限约束；运行中的线程过多时新请求会被拒绝并提示。
- Provider 原生 subagent 的详情页由 Paseo 主面板提供；宿主尚未暴露 provider subagent 深链时，点击此类行会先打开父侧聊会话，再从主面板的 Subagents 胶囊进入详情。Paseo 子 agent 可直接打开。
- Subagent 胶囊当前只汇总当前 host/daemon 上的 Paseo 子 agent 与 provider subagent；跨 host 委派的 agent 暂不显示。
- 模型配置记忆以实际生效值为准；如果保存的 Mode、思考档或 Feature 在当前 provider/model 目录中已不存在，会回退到当前默认值，不会阻塞发送。
- AgentChat 负责 transcript；输入框仍由插件持有并走 `threadsAsk`，所以「运行中发送」、模型配置记忆、附件、实验性取消、Subagent/后台任务胶囊继续生效。插件权限策略与超时仍生效，策略允许询问时审批在宿主会话内完成。
- 主会话概览、接续说明和重建说明写入 side agent 的 systemPrompt；首轮历史快照、接续/重建摘要与 passive 增量都以附件形式发送，并显示在 AgentChat 里。
- 非图片附件以本地路径引用：侧聊 agent 需要有文件读取工具才能打开（只读模式也可以读）。附件选择与剪贴板粘贴需要桌面（web）客户端；移动端照常发送文本。已发送附件由 AgentChat 展示。

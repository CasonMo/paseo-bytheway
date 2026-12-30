# ByTheWay

ByTheWay brings the context of your main Paseo session into independent side chats.
Explore ideas with one agent, compare approaches with another, or run tasks in parallel.
Each chat has its own input and history, so the main conversation continues uninterrupted.

## How it works

Each side thread runs in the main agent’s workspace, including workspaces without a project.

- When a thread starts (from the panel or the `/btw`-family commands), the plugin puts a
  main-session brief (title, cwd, latest user message) in the side agent's systemPrompt,
  sends the first-turn history snapshot as a `main-session-context.md` attachment, and sends the
  question to that agent;
- Text sent to the side agent follows the Paseo app language: system prompts, context
  snapshots and incremental updates, tool action summaries, continuation/rebuild prompts,
  cancel-helper prompts, permission denial messages, and AI title prompts use Chinese for
  `zh` and English for all other locales. New thread titles use `[侧聊]` or `[ByTheWay]`
  accordingly, and both prefixes are stripped from the panel's tab/list display;
- The host `AgentChat` renders the side agent's timeline live (text, thinking, tool calls,
  todos, permissions, and Gen-UI), while the plugin keeps its own composer below it;
- The thread directory follows Paseo agent updates live, with a 60-second metadata fallback;
  the daemon checks agents in a batch and looks up missing agents individually.
  Continued sends use live updates.
- The composer shows the active side agent's background work with a stop action; workspace
  rows show a side-chat badge. The client subscribes to the local daemon's agent list so the
  Side chat button appears above the composer in existing and new main sessions without a refresh;
- The composer shows the live queued-message count; open it to inspect, withdraw, or send
  a queued message now, and use the Queue action while a side chat is running;
- Press ⌘/Ctrl+Enter to queue a message. An idle side chat sends the first queued message
  immediately. A busy chat sends one message after each turn, without batching.
  Only messages still waiting show a queue confirmation. The queue lives in daemon memory only;
- Paseo child agents and provider-native subagents spawned by the active side agent are
  merged into a Subagent pill above the composer; the pill is hidden when there are none;
- Images sent from the panel also append a small, right-aligned thumbnail bubble from the
  plugin process, so they remain visible on every client (web/iPad) even when AgentChat does
  not render user-message images; tapping the thumbnail opens a full-screen preview inside
  the plugin, and queued images get their echo when they are actually sent;
- By default the side agent is linked to the main session: it reads the latest progress
  on demand through Paseo's built-in tools. When tool injection is unavailable, the
  plugin falls back to passive sync (incremental context attached to each message);
- Transcripts live in Paseo's own agent timelines. The plugin stores only a thread
  registry (ids, titles, status) and per-model control memory on the local machine; it
  never copies Q&A content.

## Usage

The panel, command descriptions and settings follow the Paseo app language. English,
Simplified Chinese, Japanese and Korean are supported, with English as the fallback.
Agent-facing prompts and AI titles also follow the app language: Chinese for `zh`,
English otherwise.

- `/btw <question>` continues the current side thread (or starts one); a bare `/btw` just
  opens the panel without creating anything; `/btw-new <question>` starts a new one, and
  a bare `/btw-new` opens a fresh thread draft so you can pick a saved profile or a model first;
- The `/btw` and `/btw-new` commands accept text only. Paseo does not yet pass images or
  files from the main composer to slash commands; add them from the side-chat panel with
  the paperclip or clipboard;
- A command-created or continued thread is selected immediately after the panel opens or
  refreshes; it never waits for the 20-second thread-list poll;
- The composer renders provider-native controls: Model, Thinking, Mode, and Features. Modes
  come from `listModes`, feature controls from `listFeatures`, and thinking levels from the
  model catalog. Unsupported controls are hidden automatically. Controls stay inline when
  the composer is wide enough; narrow layouts keep model and send on one row and open the
  model/run-settings sheet from the model button;
- In a new draft, select **Profile** beside Model. On narrow screens tap the model to
  open **Model & run settings**. Choose a saved Paseo agent profile and adjust its mode,
  thinking level or features before sending. Selecting a model directly or choosing
  **Follow main session** clears the profile for this draft. Profile threads use separate
  settings and skip per-model memory.
- **Model settings are remembered by default**: after a successful send or rebuild, the
  effective Mode, thinking level, and Features are stored under `provider/model`. Selecting
  that model again restores them; different models stay independent. Choosing “Follow main”
  does not apply model memory. The setting can be disabled;
- The **Subagent** pill floats above the composer and shows the active side thread's child
  count and running state. Open a row to view details; Paseo child agents can be detached or
  archived, and finished subagents can be batch-archived. Provider-native subagents are
  view-only;
- With no profile selected, new threads default to Follow: Mode, Thinking, and Features snapshot the main session when
  the provider/model match; otherwise the target provider/model defaults are used. Existing
  threads update in place without replacing the backing subagent, using Paseo 0.20's
  composer/agent control APIs so the change applies immediately;
- `/fork [prompt]` clones the current session transcript into a new parallel agent;
- The Command Center can open the ByTheWay panel and its settings;
- The threads dropdown can copy a thread's agent id to the clipboard (for handing the
  agent to another tool);
- The thread menu can pin or unpin a thread; pinned threads stay at the top of the list,
  and the pin state is stored in agent metadata so it survives a lost plugin registry;
- Each open thread has a tab, with the active thread highlighted. Tap a tab to switch
  threads or ✕ to archive it. Swipe horizontally to reach more tabs. The + button stays
  visible as you scroll.
- When a thread starts with a question, the first side-agent message is that question. An
  empty rebuild sends a short placeholder prompt. The main-session brief and
  continuation/rebuild instructions live in the agent's systemPrompt; the first-turn history
  snapshot is a visible `main-session-context.md` attachment in the AgentChat transcript;
- The top-right Issue action opens this repository's GitHub issue form in your system
  browser only when you click it; icon-only controls show hover tooltips on desktop;
- The send shortcut setting applies to every client: choose **Shift+Enter** (default;
  Enter inserts a newline and Shift+Enter sends) or **Enter** (Enter sends and Shift+Enter
  inserts a newline). The Send button always sends and ⌘/Ctrl+Enter queues;
- **Attachments**: the paperclip button picks images or files, and on desktop you can also
  paste images/files straight from the clipboard. Images travel through Paseo's native image
  channel to the model; other files are stored under the plugin data directory and referenced
  by path, so the side agent reads them with its own file tools (same as the main Paseo
  composer). Up to 8 attachments per message, 10 MB per file, 20 MB total; a message can be
  attachments-only. Images also get a plugin-side timeline thumbnail echo on every client;
  file attachments keep the host transcript behavior.
  Picking/pasting attachments is desktop (web) only for now;
- While a side chat is answering, the composer shows only Stop (when idle it shows only
  Send); the configured send shortcut sends, ⌘/Ctrl+Enter queues, and the composer shows
  the live queued-message count;
- Assistant text uses the host Markdown renderer, falling back to plain streamed text when the host renderer is unavailable; the UI language follows the Paseo app language;
- Open side threads are rendered by Paseo's own `AgentChat`, so Gen-UI blocks, host tool
  cards, diffs, approvals and attachments match the agent tab. The plugin keeps its own
  composer below AgentChat (model/thinking/mode/features, attachments, queue, stop), plus
  the Subagent and background-work pills above it. New and stopped threads show the
  plugin's empty/stopped state and composer because there is no open agent to embed;
- The panel shows a banner when a newer plugin version is available on GitHub main, including
  the required Paseo version (apply with `paseo plugin update paseo-bytheway` in a terminal).

## Settings

Open the gear or **More actions → Settings** in the side panel. Close settings to return
to your draft. Retry becomes available if loading fails or takes longer than eight seconds.
You can also open **Settings → Plugins → ByTheWay** in Paseo.

- **Default profile** takes precedence over the default model for new threads from the
  panel, `/btw-new` and `/btw`. Choose **Use default model** to clear it. If a profile changes
  or disappears before sending, reselect it or choose a model. Profiles with no model use
  the main model for the same provider, or the target provider's default or first available
  model. Continuing or rebuilding a thread uses its existing controls. Profile instructions
  apply only at initial creation.
- Default model (follow the main session or fixed provider/model). Mode, thinking, and
  provider feature controls are discovered from the active provider/model; new threads
  follow the main session when compatible and otherwise use provider/model defaults
- Remember model settings (on by default): restore the last effective Mode, thinking level,
  and Features for each model
- New threads can pick any provider; existing threads switch models in place within their own provider only
- First-turn snapshot depth, action digest, context fallback
- Attach side agents to the main session as children
- AI thread titles and the title-generation model
- Send shortcut for all clients: Shift+Enter (default; Enter inserts a newline) or Enter
  (Shift+Enter inserts a newline). The Send button always sends and ⌘/Ctrl+Enter queues
- Send while running default for non-composer paths: interrupt (default) / queue
- Finish/failure notifications and permission-wait notifications
- Permission policy (follow the main session / ask + auto-deny timeout / auto-allow read-only / deny all)
- Total concurrency limit and the experimental cancel switch

No account or extra keys are required; the plugin reuses the agent providers configured
in Paseo. Requires Paseo 0.20.2 or later. The daemon runs on any platform Paseo supports,
and the interface works on desktop, web, and mobile clients. On the iOS and Android apps and
touch web clients, the composer lifts above the on-screen keyboard while it is open.
On Android, Paseo moves the conversation while ByTheWay moves its own composer without
reparenting its native input view, so the first tap keeps focus in the side chat.
You can scroll through messages between the tabs and the composer.

## Data and permissions

- The plugin reads agent profiles from the current host through the Paseo daemon. The
  default setting stores the selected ID. The thread registry records whether a profile
  was used. The side agent receives the profile's system prompt alongside the ByTheWay
  instructions at creation. Routing notes stay on the host. The main agent and the
  saved profile keep their own settings.
- Reads: main-session and side-agent timelines through the local Paseo daemon (for
  context assembly and UI display), plus child-agent metadata and provider subagent status
  events for the composer Subagent manager. If the directory omits an agent, the plugin
  requests one timeline entry and uses the accompanying agent snapshot to check the
  workspace and session status.
- Writes: the local plugin data directory `~/.paseo/plugin-data/paseo-bytheway/`
  (thread registry, model settings memory, and the non-image files you upload under
  `uploads/<threadId>/<messageId>/`; images use Paseo's native image channel and are not
  copied to disk; model memory contains only control
  ids/values, no transcript
  content, and keeps the 50 most recently used models). Removing a thread deletes its
  upload directory; a periodic sweep removes only orphaned upload directories older than
  14 days;
- Network: remote images in side-chat messages load directly from their HTTP(S) URLs on
  the client, so the image host receives that request and the client's network address.
  Side-chat questions, context snapshots, attachments, and tool results are sent to the model
  provider you configured in Paseo, exactly like a normal Paseo session. When the panel opens, the
  plugin fetches `package.json` / `paseo-plugin.json` from this repository's main branch on
  `raw.githubusercontent.com` to check for updates (version metadata only; no session data
  is uploaded). The feedback link in the panel opens this repository's GitHub issue form
  in your external browser, only when you click it.
- A profile's mode and options can change the side agent's permissions. Unspecified
  controls use provider defaults. Following the main session inherits its mode, thinking
  level and feature toggles, including auto-accept where supported. AgentChat displays
  approval requests. By default Paseo handles them using the side agent's settings.
  Optional plugin policies can auto-allow read-only requests, deny all, or auto-deny
  unanswered requests after the configured tiered timeout;
- On hosts with a plugin service account, thread maintenance, AI titles, delayed cleanup
  of cancel helpers and permission timeouts use that account. Immediate sends, including
  queued messages dispatched to idle threads, use the caller's permissions.
- Stop: cancellation is requested through Paseo's tools first; if it does not take
  effect, the panel points to the native tab to stop the agent there.

## Known limits

- Threads are bound to the daemon and main session that created them. If the main session
  is archived, threads are marked stopped and can be rebuilt to continue;
- Thread title, pin state, and passive-sync cursor live in agent metadata as well as the
  local registry, so a lost plugin data directory can recover them from the agent. Threads
  created before metadata support still rely on the registry;
- Existing threads switch models in place within their own provider (the provider is
  fixed when the thread is created; start a new thread to use another provider). Mode,
  thinking, and provider feature changes also apply in place through the host composer
  controls; the plugin refreshes the same subagent before sending. If any switch fails,
  the message is not sent and the panel shows why;
- AI titles and experimental cancellation use short-lived background helpers. The plugin
  archives them when they finish, with a 90-second fallback for cancellation. These helpers
  are hidden from tabs, default lists, the parent subagent track and notifications;
- Running side chats are limited by the configured total concurrency cap; requests beyond
  it are rejected with a hint. If the cap blocks an immediate send to an idle chat,
  the message stays in the composer for retry, not in the queue.
- Provider-native subagent details are owned by the Paseo main panel. Until the host exposes
  a provider-subagent deep link, clicking one of those rows opens the parent side thread first;
  Paseo child agents open directly.
- The Subagent pill currently aggregates Paseo child agents and provider subagents on the
  current host/daemon only; agents delegated to another host are not shown yet.
- Model memory uses effective values. If a stored Mode, thinking level, or Feature no longer
  exists for the current provider/model, it falls back to the current default instead of
  blocking the send.
- AgentChat renders the host transcript; the plugin still owns the composer and sends through
  its thread RPC, so Send while running, model-config memory, attachments, experimental cancel,
  the Subagent pill, and the background-work row keep working. The plugin's permission policy
  and timeouts still apply; approvals are shown in the host chat when asking is allowed.
- The main-session brief, continuation instructions, and rebuild instructions live in the
  side agent's systemPrompt; the first-turn history snapshot is sent as a visible
  `main-session-context.md` attachment so the transcript starts with the plain user question plus
  that context file. Passive sync increments after the first turn are also sent as attachments.
- Non-image attachments are referenced by local path: the side agent needs its file-reading
  tools to open them (read-only modes can still read). Attachment picking and clipboard paste
  require the desktop (web) client; mobile clients send text as before.

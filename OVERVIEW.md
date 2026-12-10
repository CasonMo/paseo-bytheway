# ByTheWay

Side chats for any Paseo agent session: ask questions or run small side tasks while the
main session keeps working, and nothing is written to the main transcript.

## How it works

Each side thread is backed by a temporary agent in the same workspace:

- When a thread starts (from the panel or the `/btw`-family commands), the plugin reads
  the main session's recent conversation as a first-turn context snapshot and sends the
  question to a side agent;
- The panel subscribes directly to the side agent's timeline and streams text, thinking,
  tool calls, todos, permission requests, and per-turn usage live;
- The thread directory follows Paseo agent updates live, with a 60-second metadata fallback;
  the daemon reads agents in one batch instead of refreshing each thread separately;
- The composer shows the active side agent's background work with a stop action; workspace
  rows show a side-chat badge and every main agent's composer gets a side-chat entry;
- Paseo child agents and provider-native subagents spawned by the active side agent are
  merged into a Subagent pill above the composer; the pill is hidden when there are none;
- By default the side agent is linked to the main session: it reads the latest progress
  on demand through Paseo's built-in tools. When tool injection is unavailable, the
  plugin falls back to passive sync (incremental context attached to each message);
- Transcripts live in Paseo's own agent timelines. The plugin stores only a thread
  registry (ids, titles, status) and per-model control memory on the local machine; it
  never copies Q&A content.

## Usage

- `/btw <question>` continues the current side thread (or starts one); a bare `/btw` just
  opens the panel without creating anything; `/btw-new <question>` starts a new one, and
  a bare `/btw-new` opens a fresh thread draft so you can pick the provider/model first;
- A command-created or continued thread is selected immediately after the panel opens or
  refreshes; it never waits for the 20-second thread-list poll;
- The composer renders provider-native controls: Model, Thinking, Mode, and Features. Modes
  come from `listModes`, feature controls from `listFeatures`, and thinking levels from the
  model catalog. Unsupported controls are hidden automatically. Controls stay inline when
  the composer is wide enough; narrow layouts keep model and send on one row and open the
  model/run-settings sheet from the model button;
- **Model settings are remembered by default**: after a successful send or rebuild, the
  effective Mode, thinking level, and Features are stored under `provider/model`. Selecting
  that model again restores them; different models stay independent. Choosing “Follow main”
  does not apply model memory. The setting can be disabled;
- The **Subagent** pill floats above the composer and shows the active side thread's child
  count and running state. Open a row to view details; Paseo child agents can be detached or
  archived, and finished subagents can be batch-archived. Provider-native subagents are
  view-only;
- A **Main session** pill floats beside Subagent and opens the main agent tab;
- The final assistant message has a footer with copy, usage stats, and the current turn's
  elapsed time. Historical turns without per-turn usage only expose copy;
- New threads default to Follow: Mode, Thinking, and Features snapshot the main session when
  the provider/model match; otherwise the target provider/model defaults are used. Existing
  threads update in place without replacing the backing subagent, using Paseo 0.20's
  composer/agent control APIs so the change applies immediately;
- `/fork [prompt]` clones the current session transcript into a new parallel agent;
- The Command Center can open the ByTheWay panel and its settings;
- The threads dropdown can copy a thread's agent id to the clipboard (for handing the
  agent to another tool);
- Each thread tab has a ✕ that archives that thread in one click;
- In the built-in transcript, the thread starts with the original user prompt, reconstructed
  from the initial side-agent message so long threads do not lose the question;
- The top-right Issue action opens this repository's GitHub issue form in your system
  browser only when you click it; icon-only controls show hover tooltips on desktop;
- On desktop the panel composer sends with Enter and inserts a newline with Shift+Enter
  (same as the main Paseo composer);
- **Attachments**: the paperclip button picks images or files, and on desktop you can also
  paste images/files straight from the clipboard. Images travel through Paseo's native image
  channel to the model; other files are stored under the plugin data directory and referenced
  by path, so the side agent reads them with its own file tools (same as the main Paseo
  composer). Up to 8 attachments per message, 10 MB per file, 20 MB total; a message can be
  attachments-only. Sent attachments are echoed inside the user message bubble (image
  thumbnails, file name chips) from the local upload copy; tapping a thumbnail opens an
  in-panel full-size preview. Picking/pasting attachments is
  desktop (web) only for now;
- While a side chat is answering, the composer shows only Stop (when idle it shows only
  Send); pressing Enter queues the new message until the current answer finishes by
  default (a toast confirms), and Settings can switch to interrupting the current answer;
- Assistant text uses the host Markdown renderer, falling back to plain streamed text when the host renderer is unavailable; the UI language follows the Paseo app language;
- With Conversation mode set to AgentChat, the selected side thread and its composer are
  rendered by Paseo's own `AgentChat`, so Gen-UI blocks, host tool cards, diffs, approvals and
  attachments match the agent tab. The plugin composer and its Subagent, background-work and
  main-session pills are hidden; thread tabs stay. New and stopped threads keep the built-in
  composer because there is no open agent to embed; older hosts without `AgentChat`
  automatically keep the built-in transcript;
- The panel shows a banner when a newer plugin version is available on GitHub main, including
  the required Paseo version (apply with `paseo plugin update paseo-bytheway` in a terminal).

## Settings

Settings → Plugins → ByTheWay 侧聊:

- Default model (follow the main session or fixed provider/model). Mode, thinking, and
  provider feature controls are discovered from the active provider/model; new threads
  follow the main session when compatible and otherwise use provider/model defaults
- Remember model settings (on by default): restore the last effective Mode, thinking level,
  and Features for each model
- New threads can pick any provider; existing threads switch models in place within their own provider only
- First-turn snapshot depth, action digest, context fallback
- Chat display (Full / Collapse tool calls / Collapse turns, default Collapse turns):
  Collapse tool calls folds consecutive calls in the same turn; Collapse turns folds the
  completed turn's work into one summary row and keeps the final reply, leaving the running
  turn open. Both expand to individual calls; set the same value manually in Paseo's Chat display
- Conversation mode (Built-in / AgentChat, default Built-in): AgentChat uses Paseo's own
  conversation and composer for the selected side thread, so Gen-UI blocks, host tool cards,
  diffs and approvals render exactly as in the agent tab; the plugin composer and its
  Subagent/background/main-session pills are hidden. Built-in keeps the plugin transcript and
  composer with collapsible turns, the message footer, and jump-to-latest. New and stopped
  threads keep the built-in composer. Hosts without `AgentChat` fall back to Built-in
- Attach side agents to the main session as children
- AI thread titles and the title-generation model
- Send while running: queue (default) / interrupt
- Finish/failure notifications and permission-wait notifications
- Permission policy (follow the main session / ask + auto-deny timeout / auto-allow read-only / deny all)
- Total concurrency limit and the experimental cancel switch

No account or extra keys are required; the plugin reuses the agent providers configured
in Paseo. Requires Paseo 0.20.2 or later. The daemon runs on any platform Paseo supports,
and the interface works on desktop, web, and mobile clients. On the iPad app and touch web
clients, the composer lifts above the on-screen keyboard while it is open.

## Data and permissions

- Reads: main-session and side-agent timelines through the local Paseo daemon (for
  context assembly and UI display), plus child-agent metadata and provider subagent status
  events for the composer Subagent manager;
- Writes: the local plugin data directory `~/.paseo/plugin-data/paseo-bytheway/`
  (thread registry, model settings memory, and the attachments you upload — images and
  files — under `uploads/<threadId>/<messageId>/`; model memory contains only control
  ids/values, no transcript
  content, and keeps the 50 most recently used models). Removing a thread deletes its
  upload directory; a periodic sweep removes upload directories older than 14 days;
- Network: remote images in side-chat messages load directly from their HTTP(S) URLs on
  the client, so the image host receives that request and the client's network address.
  Side-chat questions, context snapshots, attachments, and tool results are sent to the model
  provider you configured in Paseo, exactly like a normal Paseo session. When the panel opens, the
  plugin fetches `package.json` / `paseo-plugin.json` from this repository's main branch on
  `raw.githubusercontent.com` to check for updates (version metadata only; no session data
  is uploaded). The feedback link in the panel opens this repository's GitHub issue form
  in your external browser, only when you click it.
- Permissions: new side agents inherit the main session's mode, thinking level, and provider
  feature toggles (for example OpenCode's auto-accept) at creation, so permission
  behaviour matches the main session by default. Tool permission requests from side
  agents appear inline in the panel for approval or denial; question-type requests render
  as a step-by-step form (one question per screen, single-select advances automatically,
  all answers submitted once at the last step; when the provider allows a free-form
  answer, an "Other…" field is shown). By default the plugin leaves permission
  handling to Paseo itself ("follow"), so side agents behave like the main session;
  optional plugin policies can auto-allow read-only requests, deny all, or auto-deny
  unanswered requests after the configured tiered timeout;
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
- AI titles and the experimental cancel create a short-lived `background: true` helper
  agent that archives itself when done. These helpers are hidden from tabs, default lists,
  the parent subagent track, and notifications;
- Running side chats are limited by the configured total concurrency cap; requests beyond
  it are rejected with a hint.
- Provider-native subagent details are owned by the Paseo main panel. Until the host exposes
  a provider-subagent deep link, clicking one of those rows opens the parent side thread first;
  Paseo child agents open directly.
- The Subagent pill currently aggregates Paseo child agents and provider subagents on the
  current host/daemon only; agents delegated to another host are not shown yet.
- Model memory uses effective values. If a stored Mode, thinking level, or Feature no longer
  exists for the current provider/model, it falls back to the current default instead of
  blocking the send.
- AgentChat mode follows the host transcript: the plugin's own message footer, turn separator,
  jump-to-latest button, running status row, inline permission banner, composer, and
  Subagent/background/main-session pills are replaced by Paseo's presentation or hidden.
  The plugin's permission policy and timeouts still apply; when that policy allows asking,
  approvals are answered in the host chat.
- In AgentChat mode the first row is the host's timeline entry as stored. A normal side
  thread starts with the plain user message; continuation/rebuild wrapper text is not
  stripped by the plugin, unlike the built-in transcript.
- In AgentChat mode the panel still subscribes to the side-agent timeline for thread status
  and running/stop state; the conversation and composer are rendered by the host from the
  same local daemon timeline and are not sent anywhere else.
- AgentChat mode bypasses the plugin's send path: the host composer sends directly to the
  selected side agent, so the plugin's Send while running setting, model-config memory,
  attachment upload/echo/preview, experimental cancel, and the Subagent/background/main-session
  pills do not apply. Paseo's own queue, stop, and attachment behavior applies; the plugin's
  permission policy and timeouts still apply, with approvals shown in the host chat when
  asking is allowed.
- Non-image attachments are referenced by local path: the side agent needs its file-reading
  tools to open them (read-only modes can still read). Attachment picking and clipboard paste
  require the desktop (web) client; mobile clients send text as before. Bubble echo only covers
  messages sent since 0.7.1 (earlier messages have no local upload copy).

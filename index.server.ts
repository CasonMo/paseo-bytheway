import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  modelConfigsList,
  threadsArchive,
  threadsAsk,
  threadsCancel,
  threadsList,
  threadsPin,
  threadsQueue,
  threadsQueueList,
  threadsQueuePromote,
  threadsQueueRemove,
  threadsRebuild,
  threadsRename,
  updateCheck,
} from "./shared/contracts";
import { sidekickSettings, type SidekickSettings } from "./shared/settings";
import { toThreadView } from "./shared/types";
import type { EffectiveAgentConfig } from "./shared/model-configs";
import { registerNotificationHooks, registerPermissionAutoHandlers } from "./server/hooks";
import {
  ensureLoaded as ensureModelConfigsLoaded,
  flushSave as flushModelConfigsSave,
  listModelConfigs,
  rememberModelConfig as rememberModelConfigRecord,
} from "./server/model-configs";
import {
  ensureLoaded,
  findThreadByAgentId,
  flushSave,
  listThreads,
} from "./server/registry";
import {
  archiveThread,
  askThread,
  cancelThread,
  flushQueuedThread,
  promoteQueuedThread,
  queueThread,
  rebuildThread,
  removeQueuedThread,
  renameThread,
  pinThread,
} from "./server/threads";
import {
  refreshThreadStates,
  startThreadMaintenance,
} from "./server/thread-recovery";
import { checkUpdate } from "./server/update";
import { list as listQueued } from "./server/queue";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(sidekickSettings);

  const readSettings = async (): Promise<SidekickSettings> => {
    try {
      const state = await settings.read();
      if (state.status === "ready") return state.values;
    } catch {
      // fall through to defaults
    }
    return sidekickSettings.schema.parse({});
  };

  const rememberEffectiveConfig = async (
    values: SidekickSettings,
    config: EffectiveAgentConfig,
  ): Promise<void> => {
    if (!values.rememberModelConfig) return;
    await rememberModelConfigRecord(config.provider, config.model, {
      modeId: config.modeId,
      thinkingOptionId: config.thinkingOptionId,
      featureValues: config.featureValues,
    });
  };

  const disposePermissionHooks = registerPermissionAutoHandlers(server, readSettings);
  const disposeNotificationHooks = registerNotificationHooks(server, readSettings);
  const disposeQueueHook = server.addHook("agent.turn.after", async (event, { paseo }) => {
    const thread = findThreadByAgentId(event.agent.id);
    if (!thread) return;
    await flushQueuedThread(paseo, await readSettings(), thread.id);
  });

  let stopMaintenance: (() => void) | null = null;
  const ensureMaintenance = (paseo: Parameters<typeof startThreadMaintenance>[0]) => {
    stopMaintenance ??= startThreadMaintenance(paseo);
  };

  server.handle(threadsList, async (input, { paseo }) => {
    await ensureLoaded();
    ensureMaintenance(paseo);
    const threadStatuses = await refreshThreadStates(paseo, input.mainAgentId);
    const threads = listThreads(input.mainAgentId);
    // 补齐未被逐线程刷新的条目
    for (const thread of threads) {
      if (!threadStatuses[thread.id]) {
        threadStatuses[thread.id] = thread.state === "open" ? "idle" : "closed";
      }
    }
    return {
      threads: threads.map(toThreadView),
      threadStatuses,
    };
  });

  server.handle(modelConfigsList, async () => {
    await ensureModelConfigsLoaded();
    return { configs: listModelConfigs() };
  });

  server.handle(threadsAsk, async (input, { paseo }) => {
    ensureMaintenance(paseo);
    const values = await readSettings();
    const result = await askThread(paseo, values, input);
    await rememberEffectiveConfig(values, result.effectiveConfig);
    return {
      threadId: result.threadId,
      agentId: result.agentId,
      created: result.created,
      behavior: result.behavior,
    };
  });

  server.handle(threadsArchive, async (input, { paseo }) => {
    await archiveThread(paseo, input.threadId);
    return { ok: true };
  });

  server.handle(threadsRename, async (input, { paseo }) => {
    await renameThread(paseo, input.threadId, input.title);
    return { ok: true };
  });

  server.handle(threadsPin, async (input, { paseo }) => {
    await pinThread(paseo, input.threadId, input.pinned);
    return { ok: true };
  });

  server.handle(threadsRebuild, async (input, { paseo }) => {
    const values = await readSettings();
    const result = await rebuildThread(
      paseo,
      values,
      input.threadId,
      input.question,
      input.model,
      input.thinkingOptionId,
      input.modeId,
      input.featureValues,
      input.attachments,
      input.clientRequestId,
      input.echoImages,
    );
    await rememberEffectiveConfig(values, result.effectiveConfig);
    return { threadId: result.threadId, agentId: result.agentId };
  });

  server.handle(threadsCancel, async (input, { paseo }) => {
    return cancelThread(paseo, input.threadId);
  });

  server.handle(threadsQueue, async (input, { paseo }) => {
    const values = await readSettings();
    return queueThread(
      paseo,
      values,
      input.threadId,
      input.question,
      input.attachments,
      input.echoImages,
    );
  });

  server.handle(threadsQueueList, async (input) => {
    return { items: listQueued(input.threadId) };
  });

  server.handle(threadsQueueRemove, async (input, { paseo }) => {
    return { ok: await removeQueuedThread(paseo, input.threadId, input.itemId) };
  });

  server.handle(threadsQueuePromote, async (input, { paseo }) => {
    const values = await readSettings();
    return {
      ok: await promoteQueuedThread(paseo, values, input.threadId, input.itemId),
    };
  });

  server.handle(updateCheck, async () => checkUpdate());

  return () => {
    disposePermissionHooks();
    disposeNotificationHooks();
    disposeQueueHook();
    stopMaintenance?.();
    void flushSave().catch(() => {});
    void flushModelConfigsSave().catch(() => {});
  };
}

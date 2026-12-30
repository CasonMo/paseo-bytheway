import { readAgent } from "./server/agent-lookup";
import {
  modelConfigsList,
  profilesList,
  profileFeatures,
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
import { registerNotificationHooks, registerPermissionAutoHandlers, type ServerContext } from "./server/hooks";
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
  archiveCancelHelper,
  archiveThread,
  askThread,
  cancelThread,
  flushQueuedThread,
  promoteQueuedThread,
  queueThread,
  rebuildThread,
  rememberThreadsLocale,
  removeQueuedThread,
  renameThread,
  pinThread,
} from "./server/threads";
import {
  refreshThreadStates,
  startThreadMaintenance,
} from "./server/thread-recovery";
import { sanitizeFeatureValues } from "./shared/controls";
import { getProfile, readProfiles, profileUnavailable } from "./server/profiles";
import { checkUpdate } from "./server/update";
import { list as listQueued } from "./server/queue";

export default function contribute(server: ServerContext) {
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
    if (!values.rememberModelConfig || config.fromProfile) return;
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
    if (!thread) return archiveCancelHelper(server.paseo ?? paseo, event.agent.id);
    await flushQueuedThread(paseo, await readSettings(), thread.id);
  });

  let stopMaintenance: (() => void) | null = null;
  const ensureMaintenance = (paseo: Parameters<typeof startThreadMaintenance>[0]) => {
    stopMaintenance ??= startThreadMaintenance(server.paseo ?? paseo);
  };

  server.handle(threadsList, async (input, { paseo }) => {
    await ensureLoaded();
    ensureMaintenance(paseo);
    rememberThreadsLocale(input.mainAgentId, input.locale);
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

  server.handle(profilesList, async (_, { paseo }) => {
    const profiles = await readProfiles(paseo);
    return { profiles: Array.from(profiles.values(), (profile) => profile.view) };
  });

  server.handle(profileFeatures, async (input, { paseo }) => {
    const profile = await getProfile(paseo, input.id, input.revision);
    const main = await readAgent(paseo.agents.ref(input.mainAgentId));
    if (!main || main.agent.archivedAt) throw profileUnavailable();
    const result = await paseo.providers.listFeatures({
      provider: `${profile.view.provider}/${input.model}`,
      cwd: main.agent.cwd,
      modeId: input.modeId ?? undefined,
      thinkingOptionId: input.thinkingOptionId ?? undefined,
      providerOptions: profile.options,
    });
    const features = result.features ?? [];
    const values = sanitizeFeatureValues(profile.options, features);
    return {
      features: features.map((feature) => {
        const value = values[feature.id];
        if (feature.type === "toggle" && typeof value === "boolean") return { ...feature, value };
        if (feature.type === "select" && typeof value === "string") return { ...feature, value };
        return feature;
      }),
    };
  });

  server.handle(modelConfigsList, async () => {
    await ensureModelConfigsLoaded();
    return { configs: listModelConfigs() };
  });

  server.handle(threadsAsk, async (input, { paseo }) => {
    ensureMaintenance(paseo);
    const values = await readSettings();
    const result = await askThread(paseo, values, input, server.paseo);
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
      input.locale,
    );
    await rememberEffectiveConfig(values, result.effectiveConfig);
    return { threadId: result.threadId, agentId: result.agentId };
  });

  server.handle(threadsCancel, async (input, { paseo }) => {
    return cancelThread(paseo, input.threadId, input.locale, server.paseo);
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
      input.locale,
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

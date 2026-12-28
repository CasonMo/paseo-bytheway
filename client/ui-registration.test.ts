import { createPaseoApi } from "@getpaseo/client";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { describe, expect, it, vi } from "vitest";
import { registerSidekickUi } from "./ui-registration";

vi.mock("react-native", () => ({}));

const main = { id: "main", workspaceId: "workspace" };

function setup(entries: { agent: typeof main }[] = []) {
  const listing = { entries, subscriptionId: "agents" };
  const release = vi.fn(async () => {});
  let forward: ((message: unknown) => void) | undefined;
  const paseo = createPaseoApi({
    fetchAgents: async () => listing,
    observeAgents: () => ({
      ready: Promise.resolve(listing),
      subscribe(observer: { update(message: unknown): void }) {
        forward = observer.update;
      },
      release,
    }),
  } as unknown as Parameters<typeof createPaseoApi>[0]);

  const remove = vi.fn();
  const addComposerPill = vi.fn(() => ({ remove }));
  const register = () => () => {};
  const dispose = registerSidekickUi({
    paseo,
    addComposerPill,
    addAgentPanel: register,
    addTimelineRenderer: register,
    addScreen: register,
    onNotificationOpen: register,
    addCommandCenterItem: register,
    addWorkspaceRowBadgeItem: register,
    addSettingsScreen: register,
    addSlashCommand: register,
  } as unknown as PluginClientContext);
  const loaded = new Promise<void>((resolve) => setImmediate(resolve));
  const emit = (payload: unknown) => forward?.({ type: "agent_update", payload });
  return { loaded, emit, addComposerPill, remove, dispose, release };
}

describe("side chat composer pill", () => {
  it("registers an existing main agent and removes its pill when the agent leaves", async () => {
    const { loaded, emit, addComposerPill, remove, dispose } = setup([{ agent: main }]);
    await loaded;
    expect(addComposerPill).toHaveBeenCalledOnce();
    emit({ kind: "remove", agentId: main.id });
    expect(remove).toHaveBeenCalledOnce();
    dispose();
  });

  it("registers once for a main agent created after loading and stops on unload", async () => {
    const { loaded, emit, addComposerPill, remove, dispose, release } = setup();
    await loaded;
    const update = { kind: "upsert", agent: main };
    emit(update);
    emit(update);
    expect(addComposerPill).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ agentId: main.id, workspaceId: main.workspaceId }),
    );

    dispose();
    expect(remove).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
    emit(update);
    expect(addComposerPill).toHaveBeenCalledOnce();
  });

  it("releases a late subscription without registering pills after unload", async () => {
    const { loaded, addComposerPill, dispose, release } = setup([{ agent: main }]);
    dispose();
    await loaded;
    expect(addComposerPill).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledOnce();
  });
});

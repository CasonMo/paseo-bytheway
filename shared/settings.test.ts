import { describe, expect, it } from "vitest";
import { sidekickSettings, TRANSCRIPT_RENDERER_META, TRANSCRIPT_RENDERERS } from "./settings";

describe("sidekick settings", () => {
  it("remembers model configs by default", () => {
    expect(sidekickSettings.schema.parse({}).rememberModelConfig).toBe(true);
  });

  it("collapses tool calls by default", () => {
    expect(sidekickSettings.schema.parse({}).chatDisplay).toBe("collapseTurns");
  });

  it("uses the built-in transcript by default", () => {
    expect(sidekickSettings.schema.parse({}).transcriptRenderer).toBe("builtin");
  });

  it("keeps renderer metadata in sync with the enum", () => {
    expect(Object.keys(TRANSCRIPT_RENDERER_META).sort()).toEqual([...TRANSCRIPT_RENDERERS].sort());
    expect(TRANSCRIPT_RENDERER_META.builtin.host).toBe(false);
    expect(TRANSCRIPT_RENDERER_META.host.host).toBe(true);
  });

  it("enables model config memory when migrating older settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 3);
    expect(migrated).toMatchObject({ rememberModelConfig: true });
  });

  it("adds the default chat display when migrating v4 settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 4);
    expect(migrated).toMatchObject({ chatDisplay: "collapseTurns" });
  });

  it("queues busy sends and enables notifications by default", () => {
    const values = sidekickSettings.schema.parse({});
    expect(values.busySendBehavior).toBe("queue");
    expect(values.notifyOnFinish).toBe(true);
    expect(values.notifyOnPermission).toBe(true);
  });

  it("adds busy-send and notification defaults when migrating v5 settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 5);
    expect(migrated).toMatchObject({
      busySendBehavior: "queue",
      notifyOnFinish: true,
      notifyOnPermission: true,
    });
  });

  it("adds the built-in transcript default when migrating v6 settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 6);
    expect(migrated).toMatchObject({ transcriptRenderer: "builtin" });
  });

  it("keeps an explicit transcript renderer when migrating", () => {
    const migrated = sidekickSettings.migrate?.({ transcriptRenderer: "host" }, 6);
    expect(migrated).toMatchObject({ transcriptRenderer: "host" });
  });
});

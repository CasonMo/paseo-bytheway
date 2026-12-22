import { describe, expect, it } from "vitest";
import { sidekickSettings } from "./settings";

describe("sidekick settings", () => {
  it("keeps the default model when upgrading settings without a profile", () => {
    const old = { defaultModel: "example/model" };
    const values = sidekickSettings.schema.parse(sidekickSettings.migrate?.(old, 8));
    expect(values).toMatchObject({ ...old, defaultProfileId: "" });
    expect(sidekickSettings.schema.safeParse({ defaultProfileId: "x".repeat(201) }).success).toBe(false);
  });

  it("remembers model configs by default", () => {
    expect(sidekickSettings.schema.parse({}).rememberModelConfig).toBe(true);
  });

  it("enables model config memory when migrating older settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 3);
    expect(migrated).toMatchObject({ rememberModelConfig: true });
  });

  it("interrupts busy sends and enables notifications by default", () => {
    const values = sidekickSettings.schema.parse({});
    expect(values.busySendBehavior).toBe("interrupt");
    expect(values.notifyOnFinish).toBe(true);
    expect(values.notifyOnPermission).toBe(true);
  });

  it("adds busy-send and notification defaults when migrating v5 settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 5);
    expect(migrated).toMatchObject({
      busySendBehavior: "interrupt",
      notifyOnFinish: true,
      notifyOnPermission: true,
    });
  });

  it("drops removed transcript settings when migrating v7 settings", () => {
    const migrated = sidekickSettings.migrate?.(
      { chatDisplay: "collapseTurns", transcriptRenderer: "host", defaultModel: "follow" },
      7,
    );
    expect(migrated).not.toHaveProperty("chatDisplay");
    expect(migrated).not.toHaveProperty("transcriptRenderer");
    expect(migrated).toMatchObject({ defaultModel: "follow" });
  });

  it("defaults mobile Enter to newline when migrating v9 settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 9);
    expect(migrated).toMatchObject({ mobileEnterBehavior: "newline" });
    expect(sidekickSettings.schema.parse({}).mobileEnterBehavior).toBe("newline");
    expect(
      sidekickSettings.schema.safeParse({ mobileEnterBehavior: "queue" }).success,
    ).toBe(false);
  });

  it("clamps model override strings", () => {
    expect(
      sidekickSettings.schema.safeParse({ defaultModel: "x".repeat(201) }).success,
    ).toBe(false);
    expect(
      sidekickSettings.schema.safeParse({ titleModel: "x".repeat(201) }).success,
    ).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { sidekickSettings } from "./settings";

describe("sidekick settings", () => {
  it("remembers model configs by default", () => {
    expect(sidekickSettings.schema.parse({}).rememberModelConfig).toBe(true);
  });

  it("collapses tool calls by default", () => {
    expect(sidekickSettings.schema.parse({}).chatDisplay).toBe("collapseTurns");
  });

  it("enables model config memory when migrating older settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 3);
    expect(migrated).toMatchObject({ rememberModelConfig: true });
  });

  it("adds the default chat display when migrating v4 settings", () => {
    const migrated = sidekickSettings.migrate?.({ defaultModel: "follow" }, 4);
    expect(migrated).toMatchObject({ chatDisplay: "collapseTurns" });
  });
});

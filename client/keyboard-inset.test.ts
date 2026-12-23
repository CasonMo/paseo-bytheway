import { describe, expect, it } from "vitest";
import { resolveKeyboardInset, resolveKeyboardStyles } from "./keyboard-inset";

describe("resolveKeyboardStyles", () => {
  it("moves only the plugin composer when Android AgentChat lifts the conversation", () => {
    const styles = resolveKeyboardStyles("android", true, 320);
    expect(styles.root).toBeNull();
    expect(styles.composer).toEqual({ bottom: 320 });
  });

  it("keeps Android transcript layout intact when the composer lifts", () => {
    expect(resolveKeyboardStyles("android", true, 320).root).toBeNull();
  });

  it("clears Android positioning when the keyboard closes", () => {
    const styles = resolveKeyboardStyles("android", true, 0);
    expect(styles).toEqual({ root: null, composer: null });
  });

  it("keeps Android placeholders above the composer without AgentChat", () => {
    expect(resolveKeyboardStyles("android", false, 320)).toEqual({
      root: { marginBottom: 320 },
      composer: null,
    });
  });

  it.each(["ios", "web"])("keeps the measured panel inset on %s", (platform) => {
    expect(resolveKeyboardStyles(platform, true, 286)).toEqual({
      root: { marginBottom: 286 },
      composer: null,
    });
  });

  it("clears both offsets when the keyboard closes", () => {
    expect(resolveKeyboardStyles("android", true, 0)).toEqual({ root: null, composer: null });
  });
});

describe("resolveKeyboardInset", () => {
  it("uses the raw Android keyboard height above the system bars", () => {
    expect(resolveKeyboardInset(320, 0)).toBe(320);
  });

  it("subtracts the iOS gap below the panel", () => {
    expect(resolveKeyboardInset(320, 34)).toBe(286);
  });

  it("is stable when the panel has already given up the same height", () => {
    const keyboardHeight = 320;
    const viewportHeight = 800;
    const restingBottom = 766;
    const first = resolveKeyboardInset(keyboardHeight, viewportHeight - restingBottom);
    const liftedBottom = restingBottom - first;

    expect(first).toBe(286);
    expect(resolveKeyboardInset(keyboardHeight, viewportHeight - (liftedBottom + first))).toBe(
      first,
    );
  });

  it("returns to zero when the keyboard is hidden", () => {
    expect(resolveKeyboardInset(0, 34)).toBe(0);
  });

  it("never returns a negative inset", () => {
    expect(resolveKeyboardInset(20, 34)).toBe(0);
  });

  it("rounds fractional heights", () => {
    expect(resolveKeyboardInset(320.4, 0)).toBe(320);
    expect(resolveKeyboardInset(320.6, 0)).toBe(321);
  });
});

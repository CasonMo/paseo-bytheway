import { describe, expect, it } from "vitest";
import { resolveKeyboardInset } from "./keyboard-inset";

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

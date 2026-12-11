import { describe, expect, it } from "vitest";
import { IMAGE_ECHO_KIND } from "./timeline-kinds";

describe("timeline renderer kinds", () => {
  it("matches the host's bare-id rule", () => {
    expect(IMAGE_ECHO_KIND).toMatch(/^[a-z][a-z0-9-]*$/);
  });
});

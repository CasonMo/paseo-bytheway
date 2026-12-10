import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJsonStore } from "./json-store";

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "bytheway-store-"));
  file = join(dir, "state.json");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("createJsonStore", () => {
  it("serializes concurrent flushes and leaves the latest snapshot", async () => {
    let value = { version: 1, count: 1 };
    const store = createJsonStore(file, () => value, "test");
    value = { version: 1, count: 2 };
    await Promise.all([store.flushSave(), store.flushSave()]);
    const parsed = JSON.parse(await readFile(file, "utf8")) as { count: number };
    expect(parsed.count).toBe(2);
  });

  it("debounced saves eventually write", async () => {
    let value = { version: 1, count: 3 };
    const store = createJsonStore(file, () => value, "test");
    store.scheduleSave();
    value = { version: 1, count: 4 };
    await store.flushSave();
    const parsed = JSON.parse(await readFile(file, "utf8")) as { count: number };
    expect(parsed.count).toBe(4);
  });
});

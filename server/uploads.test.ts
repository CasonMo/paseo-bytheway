import { mkdtemp, readFile, readdir, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { UserAttachment } from "../shared/attachments";
import {
  removeThreadUploads,
  saveMessageAttachments,
  sweepStaleUploads,
} from "./uploads";

let baseDir: string;

const textFile = (fileName: string, text = "x"): UserAttachment => ({
  kind: "file",
  fileName,
  mimeType: "text/plain",
  data: Buffer.from(text).toString("base64"),
});

beforeEach(async () => {
  baseDir = await mkdtemp(join(tmpdir(), "bytheway-uploads-"));
});

afterEach(async () => {
  await rm(baseDir, { recursive: true, force: true });
});

describe("saveMessageAttachments", () => {
  it("writes decoded bytes and returns uploaded_file descriptors for files only", async () => {
    const data = Buffer.from("hello attachment").toString("base64");
    const saved = await saveMessageAttachments(
      "sk_test",
      "msg_1",
      [
        { kind: "file", fileName: "notes.txt", mimeType: "text/plain", data },
        { kind: "image", fileName: "pic.png", mimeType: "image/png", data },
      ],
      baseDir,
    );
    expect(saved).toHaveLength(1);
    expect(saved[0].type).toBe("uploaded_file");
    expect(saved[0].fileName).toBe("notes.txt");
    expect(saved[0].mimeType).toBe("text/plain");
    expect(saved[0].size).toBe(Buffer.from("hello attachment").byteLength);
    expect(await readFile(saved[0].path, "utf8")).toBe("hello attachment");
    expect(saved[0].path.startsWith(join(baseDir, "sk_test", "msg_1"))).toBe(true);
  });

  it("sanitizes path traversal and control characters in file names", async () => {
    const [saved] = await saveMessageAttachments(
      "sk_test",
      "msg_1",
      [textFile("../../evil:name.txt")],
      baseDir,
    );
    expect(saved.fileName).not.toContain("..");
    expect(saved.fileName).not.toContain("/");
    expect(saved.path.startsWith(join(baseDir, "sk_test", "msg_1"))).toBe(true);
  });

  it("returns empty list for no attachments without creating directories", async () => {
    expect(await saveMessageAttachments("sk_test", "msg_1", [], baseDir)).toEqual([]);
    expect(await readdir(baseDir)).toEqual([]);
  });

  it("does not persist image copies", async () => {
    const data = Buffer.from("image-bytes").toString("base64");
    const saved = await saveMessageAttachments(
      "sk_test",
      "msg_1",
      [{ kind: "image", fileName: "pic.png", mimeType: "image/png", data }],
      baseDir,
    );
    expect(saved).toEqual([]);
    expect(await readdir(baseDir)).toEqual([]);
  });
});

describe("removeThreadUploads", () => {
  it("removes only the thread's upload directory", async () => {
    await saveMessageAttachments("sk_a", "msg_1", [textFile("a.txt")], baseDir);
    await saveMessageAttachments("sk_b", "msg_1", [textFile("b.txt")], baseDir);
    await removeThreadUploads("sk_a", baseDir);
    expect(await readdir(baseDir)).toEqual(["sk_b"]);
  });

  it("is a no-op for unknown threads", async () => {
    await expect(removeThreadUploads("sk_missing", baseDir)).resolves.toBeUndefined();
  });
});

describe("sweepStaleUploads", () => {
  it("removes old directories and keeps recent ones", async () => {
    const [old] = await saveMessageAttachments("sk_old", "msg_1", [textFile("a.txt")], baseDir);
    await saveMessageAttachments("sk_new", "msg_1", [textFile("b.txt")], baseDir);
    const past = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
    await utimes(join(baseDir, "sk_old"), past, past);
    await sweepStaleUploads(baseDir);
    expect(await readdir(baseDir)).toEqual(["sk_new"]);
    expect(old.path).toContain("sk_old");
  });

  it("tolerates a missing base directory", async () => {
    await expect(sweepStaleUploads(join(baseDir, "missing"))).resolves.toBeUndefined();
  });

  it("keeps directories for known threads even when old", async () => {
    await saveMessageAttachments("sk_keep", "msg_1", [textFile("a.txt")], baseDir);
    const past = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
    await utimes(join(baseDir, "sk_keep"), past, past);
    await sweepStaleUploads(baseDir, undefined, new Set(["sk_keep"]));
    expect(await readdir(baseDir)).toEqual(["sk_keep"]);
  });
});

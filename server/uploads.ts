import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { UserAttachment } from "../shared/attachments";

/**
 * 附件落盘：按 线程/消息 分组写入插件数据目录。只有非图片文件需要落盘并以
 * uploaded_file 路径引用；图片走 Paseo 原生 images 通道，不再保存副本。
 */

export interface UploadedFileAttachment {
  type: "uploaded_file";
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  path: string;
}

const defaultBaseDir = join(homedir(), ".paseo", "plugin-data", "paseo-bytheway", "uploads");
const STALE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

function sanitizeFileName(value: string): string {
  const name = basename(value)
    .replace(/[\p{Cc}\\/:*?"<>|]/gu, "_")
    .trim();
  return name.length > 0 && name !== "." && name !== ".." ? name.slice(0, 200) : "upload";
}

function messageDir(threadId: string, messageId: string, baseDir: string): string {
  return join(baseDir, sanitizeFileName(threadId), sanitizeFileName(messageId));
}

export async function saveMessageAttachments(
  threadId: string,
  messageId: string,
  attachments: readonly UserAttachment[],
  baseDir: string = defaultBaseDir,
): Promise<UploadedFileAttachment[]> {
  const files = attachments.filter((item) => item.kind === "file");
  if (files.length === 0) return [];
  const dir = messageDir(threadId, messageId, baseDir);
  await mkdir(dir, { recursive: true });
  const saved: UploadedFileAttachment[] = [];
  for (const [index, item] of files.entries()) {
    const bytes = Buffer.from(item.data, "base64");
    const id = `up_${Date.now().toString(36)}_${index}`;
    const fileName = sanitizeFileName(item.fileName);
    const storedName = `${id}-${fileName}`;
    const path = join(dir, storedName);
    await writeFile(path, bytes);
    saved.push({
      type: "uploaded_file",
      id,
      fileName,
      mimeType: item.mimeType,
      size: bytes.byteLength,
      path,
    });
  }
  return saved;
}

export async function removeThreadUploads(
  threadId: string,
  baseDir: string = defaultBaseDir,
): Promise<void> {
  await rm(join(baseDir, sanitizeFileName(threadId)), { recursive: true, force: true });
}

/** 清扫遗留上传目录（线程异常退出等场景），尽力而为。 */
export async function sweepStaleUploads(
  baseDir: string = defaultBaseDir,
  maxAgeMs: number = STALE_MAX_AGE_MS,
  keepThreadIds: ReadonlySet<string> = new Set(),
): Promise<void> {
  let entries;
  try {
    entries = await readdir(baseDir, { withFileTypes: true });
  } catch {
    return;
  }
  const cutoff = Date.now() - maxAgeMs;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (keepThreadIds.has(entry.name)) continue;
    const dir = join(baseDir, entry.name);
    try {
      const info = await stat(dir);
      if (info.mtimeMs < cutoff) await rm(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

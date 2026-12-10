import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { UserAttachment } from "../shared/attachments";

/**
 * 附件落盘：按 线程/消息 分组写入插件数据目录。文件再以 uploaded_file 路径引用
 * 交给 daemon，侧聊 agent 用自己的文件工具读取（与 Paseo 主输入框的文件附件行为一致）；
 * 图片副本供客户端在消息气泡里回显（daemon timeline 的 user_message 不带图片）。
 */

export interface UploadedFileAttachment {
  type: "uploaded_file";
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  path: string;
}

interface ManifestEntry {
  kind: "image" | "file";
  fileName: string;
  mimeType: string;
  storedName: string;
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
  if (attachments.length === 0) return [];
  const dir = messageDir(threadId, messageId, baseDir);
  await mkdir(dir, { recursive: true });
  const manifest: ManifestEntry[] = [];
  const saved: UploadedFileAttachment[] = [];
  for (const [index, item] of attachments.entries()) {
    const bytes = Buffer.from(item.data, "base64");
    const id = `up_${Date.now().toString(36)}_${index}`;
    const fileName = sanitizeFileName(item.fileName);
    const storedName = `${id}-${fileName}`;
    const path = join(dir, storedName);
    await writeFile(path, bytes);
    manifest.push({ kind: item.kind, fileName, mimeType: item.mimeType, storedName });
    if (item.kind === "file") {
      saved.push({
        type: "uploaded_file",
        id,
        fileName,
        mimeType: item.mimeType,
        size: bytes.byteLength,
        path,
      });
    }
  }
  await writeFile(join(dir, "index.json"), JSON.stringify(manifest));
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
    const dir = join(baseDir, entry.name);
    try {
      const info = await stat(dir);
      if (info.mtimeMs < cutoff) await rm(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

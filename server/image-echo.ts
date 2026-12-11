import { randomUUID } from "node:crypto";
import type { UserAttachment } from "../shared/attachments";
import { fallbackImageEcho, type ImageEchoData } from "../shared/image-echo";
import { IMAGE_ECHO_KIND } from "../shared/timeline-kinds";
import type { PaseoApi } from "./thread-metadata";

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 把「用户发送的图片」写进侧聊 agent 的 timeline。
 * 只有插件进程可以追加 plugin item；浏览器/移动端客户端调用会被 daemon 拒绝。
 */
export async function appendImageEcho(
  paseo: PaseoApi,
  agentId: string,
  echo: ImageEchoData | null | undefined,
  attachments?: readonly UserAttachment[],
): Promise<void> {
  const data = echo ?? fallbackImageEcho(attachments);
  if (!data) return;
  try {
    await paseo.agents.ref(agentId).timeline.append({
      type: "plugin",
      id: `image_echo_${randomUUID()}`,
      kind: IMAGE_ECHO_KIND,
      version: 1,
      data,
    });
  } catch (error) {
    console.warn(`[bytheway] image echo append failed (agent ${agentId}): ${message(error)}`);
  }
}

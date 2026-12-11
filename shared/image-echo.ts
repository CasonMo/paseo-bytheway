import { z } from "zod";
import type { UserAttachment } from "./attachments";

export const IMAGE_ECHO_MAX_IMAGES = 8;
export const IMAGE_ECHO_MAX_DATA_CHARS = 900_000;
export const IMAGE_ECHO_MAX_TOTAL_CHARS = 2_400_000;

export const imageEchoImageSchema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z.string().max(120).optional(),
  /** 缩略图或原图的 data URL；过长时省略，由客户端渲染为文件占位。 */
  dataUrl: z.string().max(IMAGE_ECHO_MAX_DATA_CHARS).optional(),
});

export const imageEchoSchema = z.object({
  images: z.array(imageEchoImageSchema).min(1).max(IMAGE_ECHO_MAX_IMAGES),
});

export type ImageEchoData = z.infer<typeof imageEchoSchema>;
export type ImageEchoImage = z.infer<typeof imageEchoImageSchema>;

/** 服务端兜底：没有客户端缩略图时，用原始图片数据生成有界回显。 */
export function fallbackImageEcho(
  attachments: readonly UserAttachment[] | undefined,
): ImageEchoData | null {
  const images = (attachments ?? []).filter((item) => item.kind === "image");
  if (images.length === 0) return null;
  let used = 0;
  const echoed: ImageEchoImage[] = [];
  for (const image of images.slice(0, IMAGE_ECHO_MAX_IMAGES)) {
    const dataUrl = `data:${image.mimeType};base64,${image.data}`;
    if (
      dataUrl.length <= IMAGE_ECHO_MAX_DATA_CHARS &&
      used + dataUrl.length <= IMAGE_ECHO_MAX_TOTAL_CHARS
    ) {
      used += dataUrl.length;
      echoed.push({ fileName: image.fileName, mimeType: image.mimeType, dataUrl });
    } else {
      echoed.push({ fileName: image.fileName, mimeType: image.mimeType });
    }
  }
  return echoed.length > 0 ? { images: echoed } : null;
}

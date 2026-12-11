import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Image, Platform, Text, View } from "react-native";
import type { PendingAttachment } from "./panel/types";
import { useT } from "./i18n";
import {
  IMAGE_ECHO_MAX_DATA_CHARS,
  IMAGE_ECHO_MAX_IMAGES,
  IMAGE_ECHO_MAX_TOTAL_CHARS,
  imageEchoSchema,
  type ImageEchoData,
} from "../shared/image-echo";

const THUMBNAIL_MAX_EDGE = 720;

export { imageEchoSchema };
export type { ImageEchoData };

async function thumbnailDataUrl(source: string): Promise<string | null> {
  if (Platform.OS !== "web" || typeof document === "undefined" || typeof window === "undefined") {
    return null;
  }
  return await new Promise<string | null>((resolve) => {
    const image = new window.Image();
    image.onerror = () => resolve(null);
    image.onload = () => {
      try {
        const scale = Math.min(
          1,
          THUMBNAIL_MAX_EDGE / Math.max(1, image.naturalWidth, image.naturalHeight),
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) {
          resolve(null);
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      } catch {
        resolve(null);
      }
    };
    image.src = source;
  });
}

/** Builds a bounded, host-renderable image echo for the side timeline. */
export async function buildImageEcho(
  attachments: readonly PendingAttachment[],
): Promise<ImageEchoData | null> {
  const images = attachments.filter((item) => item.kind === "image").slice(0, IMAGE_ECHO_MAX_IMAGES);
  if (images.length === 0) return null;
  const echoed: ImageEchoData["images"] = [];
  let used = 0;
  for (const image of images) {
    const original = `data:${image.mimeType};base64,${image.data}`;
    const thumbnail = await thumbnailDataUrl(original);
    const candidate =
      thumbnail && thumbnail.length <= IMAGE_ECHO_MAX_DATA_CHARS
        ? thumbnail
        : original.length <= IMAGE_ECHO_MAX_DATA_CHARS
          ? original
          : null;
    const dataUrl =
      candidate && used + candidate.length <= IMAGE_ECHO_MAX_TOTAL_CHARS ? candidate : null;
    if (dataUrl) used += dataUrl.length;
    echoed.push({
      fileName: image.fileName,
      mimeType: image.mimeType,
      ...(dataUrl ? { dataUrl } : {}),
    });
  }
  return echoed.length > 0 ? { images: echoed } : null;
}

export function ImageEchoItem({ theme, item }: PluginTimelineItemProps<ImageEchoData>) {
  const t = useT();
  return (
    <View style={{ gap: 6, marginVertical: 4 }}>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
        {t.imageEchoLabel}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {item.data.images.map((image) => (
          <View key={`${image.fileName}:${image.dataUrl?.length ?? 0}`} style={{ gap: 3 }}>
            {image.dataUrl ? (
              <Image
                source={{ uri: image.dataUrl }}
                resizeMode="contain"
                style={{
                  width: 220,
                  height: 150,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                }}
              />
            ) : (
              <View
                style={{
                  width: 220,
                  height: 48,
                  borderRadius: 8,
                  justifyContent: "center",
                  paddingHorizontal: 10,
                  backgroundColor: theme.colors.surface1,
                }}
              >
                <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 12 }}>
                  {image.fileName}
                </Text>
              </View>
            )}
            <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 10 }}>
              {image.fileName}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

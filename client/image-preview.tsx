import type { PluginClientContext, PluginScreenProps } from "@getpaseo/plugin/client";
import { Image, Pressable, Text, View } from "react-native";
import { useT } from "./i18n";
import { messages } from "./messages";

export const IMAGE_PREVIEW_SCREEN_ID = "bytheway-image-preview";

let previewDataUrl: string | null = null;
let openPreviewScreen:
  | ((input: { screenId: string; params: Record<string, string> }) => void)
  | null = null;

export function registerImagePreview(context: PluginClientContext): () => void {
  openPreviewScreen = (input) => context.openScreen(input);
  return context.addScreen({
    id: IMAGE_PREVIEW_SCREEN_ID,
    title: messages.message("imagePreviewTitle"),
    Component: ImagePreviewScreen,
  });
}

export function openImagePreview(dataUrl: string, agentId: string): void {
  previewDataUrl = dataUrl;
  openPreviewScreen?.({
    screenId: IMAGE_PREVIEW_SCREEN_ID,
    params: { agentId, key: String(Date.now()) },
  });
}

export function ImagePreviewScreen({ theme, params, navigation }: PluginScreenProps) {
  const t = useT();
  const agentId = params.agentId;
  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 12,
        }}
      >
        <Text style={{ flex: 1, color: "#fff", fontSize: 14, fontWeight: "600" }}>
          {t.imagePreviewTitle}
        </Text>
        {navigation && agentId ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.close}
            hitSlop={10}
            onPress={() => navigation.openAgent({ agentId })}
          >
            <Text style={{ color: theme.colors.accent, fontSize: 13 }}>{t.close}</Text>
          </Pressable>
        ) : null}
      </View>
      {previewDataUrl ? (
        <Image
          source={{ uri: previewDataUrl }}
          resizeMode="contain"
          style={{ flex: 1, width: "100%" }}
        />
      ) : null}
    </View>
  );
}

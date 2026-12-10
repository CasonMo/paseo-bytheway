import type { PluginTheme } from "@getpaseo/plugin";
import { Pressable, Text, View } from "react-native";
import type { ProviderFeatureLike } from "../../shared/controls";
import { Icon } from "../host-ui";
import { useT } from "../i18n";
import type { PanelStyles } from "./styles";

export function FeatureControl({
  feature,
  value,
  variant,
  theme,
  styles,
  onToggle,
  onOpen,
}: {
  feature: ProviderFeatureLike;
  value: unknown;
  variant: "chip" | "row";
  theme: PluginTheme;
  styles: PanelStyles;
  onToggle: (featureId: string, active: boolean) => void;
  onOpen: (featureId: string) => void;
}) {
  const t = useT();
  if (feature.type === "toggle") {
    const active = Boolean(value);
    if (variant === "chip") {
      return (
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: active }}
          accessibilityLabel={feature.label}
          style={styles.composerChip}
          onPress={() => onToggle(feature.id, active)}
        >
          <Text
            numberOfLines={1}
            style={{
              color: active ? theme.colors.accent : theme.colors.foregroundMuted,
              fontSize: 11,
            }}
          >
            {feature.label}
          </Text>
        </Pressable>
      );
    }
    return (
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: active }}
        style={styles.modalRow}
        onPress={() => onToggle(feature.id, active)}
      >
        <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>
          {feature.label}
        </Text>
        <Text
          style={{
            color: active ? theme.colors.accent : theme.colors.foregroundMuted,
            fontSize: 12,
            fontWeight: "600",
          }}
        >
          {active ? t.featureOn : t.featureOff}
        </Text>
      </Pressable>
    );
  }

  const option = feature.options.find((candidate) => candidate.id === value);
  const label = option?.label ?? String(value ?? t.providerDefault);
  if (variant === "chip") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={feature.label}
        style={[styles.composerChip, styles.controlChip]}
        onPress={() => onOpen(feature.id)}
      >
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.thinkingChipText}>
          {`${feature.label}: ${label}`}
        </Text>
        <Icon name="ChevronDown" size={10} color={theme.colors.foregroundMuted} />
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      style={styles.modalRow}
      onPress={() => onOpen(feature.id)}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{feature.label}</Text>
        <Text style={styles.muted}>{label}</Text>
      </View>
      <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

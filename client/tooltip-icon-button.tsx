import type { PluginTheme } from "@getpaseo/plugin";
import { useState } from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Icon } from "./host-ui";

export function TooltipIconButton({
  theme,
  label,
  icon,
  iconSize = 14,
  iconColor,
  onPress,
  style,
  containerStyle,
  disabled = false,
  expanded,
  hitSlop = 8,
  placement = "top",
  align = "center",
}: {
  theme: PluginTheme;
  label: string;
  icon: string;
  iconSize?: number;
  iconColor?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  disabled?: boolean;
  expanded?: boolean;
  hitSlop?: number;
  placement?: "top" | "bottom";
  align?: "left" | "right" | "center";
}) {
  const [hovered, setHovered] = useState(false);
  const horizontal =
    align === "left"
      ? { left: 0 }
      : align === "right"
        ? { right: 0 }
        : { left: -60, width: 150, alignItems: "center" as const };

  return (
    <View style={[{ position: "relative", zIndex: hovered ? 200 : 1 }, containerStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, expanded }}
        disabled={disabled}
        hitSlop={hitSlop}
        onBlur={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPress={onPress}
        style={style}
      >
        <Icon name={icon} size={iconSize} color={iconColor ?? theme.colors.foreground} />
      </Pressable>
      {hovered ? (
        <View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              zIndex: 300,
              ...(placement === "bottom"
                ? { top: "100%", marginTop: 6 }
                : { bottom: "100%", marginBottom: 6 }),
            },
            horizontal,
          ]}
        >
          <View
            style={{
              minWidth: 120,
              maxWidth: 220,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
              paddingHorizontal: 8,
              paddingVertical: 4,
              shadowColor: "#000",
              shadowOpacity: 0.18,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 3 },
              elevation: 6,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 11.5 }}>
              {label}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

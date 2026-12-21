import type { PluginTheme } from "@getpaseo/plugin";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type {
  ProfileView,
  RememberedModelConfigView,
  ThreadRuntimeStatus,
  ThreadView,
} from "../../shared/contracts";
import type { ProviderFeatureLike, ProviderModeLike } from "../../shared/controls";
import { modelConfigKey } from "../../shared/model-configs";
import type { ThinkingChoice } from "../../shared/thinking";
import { copyText, Icon, ProviderIcon, ScrollView, TextInput, useToast } from "../host-ui";
import { useT } from "../i18n";
import { OverlaySheet } from "../overlay";
import { TooltipIconButton } from "../tooltip-icon-button";
import type { PanelStyles } from "./styles";
import type { ProviderCatalogEntry, QueuedMessageItem, ThinkingOption } from "./types";
import { statusMeta, stripThreadPrefix } from "./utils";
import { FeatureControl } from "./feature-control";

export function ThreadsSheet({
  open,
  onClose,
  theme,
  styles,
  threads,
  selectedId,
  statusOf,
  displayTitle,
  onSelect,
  onArchive,
  onRename,
  onTogglePin,
}: {
  open: boolean;
  onClose: () => void;
  theme: PluginTheme;
  styles: PanelStyles;
  threads: ThreadView[];
  selectedId: string | null | undefined;
  statusOf: (thread: ThreadView) => ThreadRuntimeStatus;
  displayTitle: (thread: ThreadView) => string;
  onSelect: (threadId: string) => void;
  onArchive: (threadId: string) => void;
  onRename: (thread: ThreadView) => void;
  onTogglePin: (thread: ThreadView) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);

  const filteredThreads = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return threads;
    return threads.filter(
      (thread) =>
        thread.title.toLowerCase().includes(needle) || thread.id.toLowerCase().includes(needle),
    );
  }, [threads, query]);

  const close = () => {
    setMenuId(null);
    onClose();
  };

  return (
    <OverlaySheet open={open} onClose={close} title={t.threadsSheet} theme={theme}>
      <ScrollView
        style={{ maxHeight: 420 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 8 }}
      >
        <TextInput
          style={[styles.input, { minHeight: 36, maxHeight: 36 }]}
          placeholder={t.searchThreads}
          placeholderTextColor={theme.colors.foregroundMuted}
          value={query}
          onChangeText={setQuery}
        />
        {filteredThreads.map((thread) => {
          const current = thread.id === selectedId;
          const openMenu = menuId === thread.id;
          const meta = statusMeta(statusOf(thread), theme, t);
          return (
            <View
              key={thread.id}
              style={[
                styles.modalRow,
                { flexDirection: "column", alignItems: "stretch", gap: 6 },
                current
                  ? {
                      backgroundColor: theme.colors.surface2,
                      borderLeftWidth: 2,
                      borderLeftColor: theme.colors.accent,
                    }
                  : null,
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    onSelect(thread.id);
                    close();
                  }}
                  style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: meta.color }} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                      {thread.pinned ? "📌 " : ""}
                      {displayTitle(thread)}
                    </Text>
                    <Text numberOfLines={1} style={styles.muted}>
                      {thread.modeId ?? t.providerDefault} · {meta.label}
                      {thread.model ? ` · ${thread.model}` : ""}
                    </Text>
                  </View>
                </Pressable>
                {current ? (
                  <View
                    style={{
                      borderRadius: 999,
                      backgroundColor: theme.colors.surface2,
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                    }}
                  >
                    <Text style={{ color: theme.colors.accent, fontSize: 10.5 }}>{t.currentBadge}</Text>
                  </View>
                ) : null}
                <TooltipIconButton
                  theme={theme}
                  label={`${t.a11yThreadActions} ${displayTitle(thread)}`}
                  icon="Ellipsis"
                  iconSize={15}
                  iconColor={theme.colors.foregroundMuted}
                  style={{ padding: 4 }}
                  align="right"
                  onPress={() => setMenuId(openMenu ? null : thread.id)}
                />
              </View>
              {openMenu ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingLeft: 14 }}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.chip}
                    onPress={() => {
                      setMenuId(null);
                      void (async () => {
                        try {
                          await copyText(thread.agentId);
                          toast.show(t.copied, { variant: "success" });
                        } catch {
                          toast.error(t.copyFailed);
                        }
                      })();
                    }}
                  >
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
                      {t.copyId}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.chip}
                    onPress={() => {
                      setMenuId(null);
                      onRename(thread);
                    }}
                  >
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
                      {t.rename}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.chip}
                    onPress={() => {
                      setMenuId(null);
                      onTogglePin(thread);
                    }}
                  >
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
                      {thread.pinned ? t.unpin : t.pin}
                    </Text>
                  </Pressable>
                  {thread.state === "open" ? (
                    <Pressable
                      accessibilityRole="button"
                      style={[styles.chip, { borderColor: theme.colors.statusDanger }]}
                      onPress={() => {
                        setMenuId(null);
                        onArchive(thread.id);
                      }}
                    >
                      <Text style={{ color: theme.colors.statusDanger, fontSize: 11.5 }}>
                        {t.archive}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
        {filteredThreads.length === 0 ? <Text style={styles.muted}>{t.noThreadMatches}</Text> : null}
      </ScrollView>
    </OverlaySheet>
  );
}

export function ModelSheet({
  open,
  onClose,
  theme,
  styles,
  providerLocked,
  lockedProvider,
  providerCatalog,
  pickerProvider,
  onPickerProvider,
  rememberModelConfig,
  rememberedModelConfigs,
  mainAgent,
  onFollowMain,
  onPickModel,
}: {
  open: boolean;
  onClose: () => void;
  theme: PluginTheme;
  styles: PanelStyles;
  providerLocked: boolean;
  lockedProvider: string | null;
  providerCatalog: ProviderCatalogEntry[];
  pickerProvider: string | null;
  onPickerProvider: (providerId: string) => void;
  rememberModelConfig: boolean;
  rememberedModelConfigs: Record<string, RememberedModelConfigView>;
  mainAgent: { provider: string; model: string | null } | null;
  onFollowMain: () => void;
  onPickModel: (provider: string, model: string, matchesMain: boolean) => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const effectivePickerProvider = providerLocked ? lockedProvider : pickerProvider;
  const pickerModels = useMemo(
    () => providerCatalog.find((entry) => entry.id === effectivePickerProvider)?.models ?? [],
    [providerCatalog, effectivePickerProvider],
  );
  const filteredModels = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return pickerModels;
    return pickerModels.filter(
      (model) =>
        model.label.toLowerCase().includes(needle) || model.id.toLowerCase().includes(needle),
    );
  }, [pickerModels, query]);

  return (
    <OverlaySheet open={open} onClose={onClose} title={t.modelsSheet} theme={theme}>
      <ScrollView
        style={{ maxHeight: 420 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 8 }}
      >
        <TextInput
          style={[styles.input, { minHeight: 36, maxHeight: 36 }]}
          placeholder={t.searchModels}
          placeholderTextColor={theme.colors.foregroundMuted}
          value={query}
          onChangeText={setQuery}
        />
        {providerLocked ? (
          <Text style={styles.muted}>
            {t.providerLocked(
              providerCatalog.find((entry) => entry.id === lockedProvider)?.label ??
                lockedProvider ??
                "",
            )}
          </Text>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {providerCatalog.map((entry) => {
              const active = entry.id === pickerProvider;
              return (
                <Pressable
                  key={entry.id}
                  accessibilityRole="button"
                  style={[styles.chip, active ? { borderColor: theme.colors.accent } : null]}
                  onPress={() => onPickerProvider(entry.id)}
                >
                  <ProviderIcon
                    provider={entry.id}
                    size={12}
                    color={theme.colors.foregroundMuted}
                  />
                  <Text
                    style={{
                      color: active ? theme.colors.accent : theme.colors.foregroundMuted,
                      fontSize: 11,
                    }}
                  >
                    {entry.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        <Text style={styles.muted}>{t.modelsSheetHint}</Text>
        {rememberModelConfig ? <Text style={styles.muted}>{t.modelConfigSheetHint}</Text> : null}
        {!providerLocked ? (
          <Pressable accessibilityRole="button" style={styles.modalRow} onPress={onFollowMain}>
            <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
              {t.followMain}
              {mainAgent?.model ? `（${mainAgent.model}）` : ""}
            </Text>
          </Pressable>
        ) : null}
        {filteredModels.map((model) => {
          const key = effectivePickerProvider
            ? modelConfigKey(effectivePickerProvider, model.id)
            : null;
          const remembered =
            rememberModelConfig && key ? rememberedModelConfigs[key] : undefined;
          return (
            <Pressable
              key={model.id}
              accessibilityRole="button"
              style={styles.modalRow}
              onPress={() => {
                if (!effectivePickerProvider) return;
                const matchesMain =
                  effectivePickerProvider === mainAgent?.provider &&
                  model.id === (mainAgent?.model ?? "");
                // 统一存 "provider/model"：provider 恒为第一段，兼容含 "/" 的模型 id
                onPickModel(effectivePickerProvider, model.id, matchesMain);
              }}
            >
              <View
                style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                {effectivePickerProvider ? (
                  <ProviderIcon
                    provider={effectivePickerProvider}
                    size={12}
                    color={theme.colors.foregroundMuted}
                  />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={{ color: theme.colors.foreground, fontSize: 12.5, flexShrink: 1 }}
                >
                  {model.label}
                </Text>
                {remembered ? (
                  <Text style={{ color: theme.colors.accent, fontSize: 10 }}>
                    {t.modelConfigRemembered}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
        {filteredModels.length === 0 ? <Text style={styles.muted}>{t.noModels}</Text> : null}
      </ScrollView>
    </OverlaySheet>
  );
}

export function ProfileSheet({
  open,
  onClose,
  theme,
  styles,
  profiles,
  failed,
  activeId,
  onSelect,
  onFollowMain,
}: {
  open: boolean;
  onClose: () => void;
  theme: PluginTheme;
  styles: PanelStyles;
  profiles: ProfileView[] | null;
  failed: boolean;
  activeId?: string | null;
  onSelect: (profile: ProfileView) => void;
  onFollowMain: () => void;
}) {
  const t = useT();
  return (
    <OverlaySheet open={open} onClose={onClose} title={t.profile} theme={theme}>
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 4 }}>
        <Pressable accessibilityRole="button" style={styles.modalRow} onPress={onFollowMain}>
          <Text style={{ color: theme.colors.foreground }}>{t.followMain}</Text>
        </Pressable>
        {failed || !profiles?.length ? (
          <Text style={styles.muted}>
            {failed ? t.profilesFailed : profiles ? t.noProfiles : t.profilesLoading}
          </Text>
        ) : null}
        {profiles?.map((profile) => (
          <Pressable
            key={profile.id}
            accessibilityRole="button"
            accessibilityState={{ selected: profile.id === activeId }}
            style={styles.modalRow}
            onPress={() => onSelect(profile)}
          >
            <ProviderIcon provider={profile.provider} size={14} color={theme.colors.foregroundMuted} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{profile.name}</Text>
              <Text style={styles.muted}>
                {[profile.provider, profile.model, profile.modeId, profile.thinkingOptionId]
                  .filter(Boolean).join(" · ")}
              </Text>
            </View>
            {profile.id === activeId ? <Text style={{ color: theme.colors.accent }}>✓</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
    </OverlaySheet>
  );
}

export function RunSettingsSheet({
  open,
  onClose,
  theme,
  styles,
  profileLabel,
  onOpenProfile,
  currentModelLabel,
  thinkingChipLabel,
  targetThinkingOptions,
  currentModeLabel,
  controlsReady,
  modeCatalog,
  featureCatalog,
  featureValues,
  onOpenModel,
  onOpenThinking,
  onOpenMode,
  onOpenFeature,
  onToggleFeature,
}: {
  open: boolean;
  onClose: () => void;
  theme: PluginTheme;
  styles: PanelStyles;
  profileLabel?: string;
  onOpenProfile: () => void;
  currentModelLabel: string;
  thinkingChipLabel: string;
  targetThinkingOptions: ThinkingOption[];
  currentModeLabel: string;
  controlsReady: boolean;
  modeCatalog: ProviderModeLike[];
  featureCatalog: ProviderFeatureLike[];
  featureValues: Record<string, unknown>;
  onOpenModel: () => void;
  onOpenThinking: () => void;
  onOpenMode: () => void;
  onOpenFeature: (featureId: string) => void;
  onToggleFeature: (featureId: string, active: boolean) => void;
}) {
  const t = useT();
  return (
    <OverlaySheet open={open} onClose={onClose} title={t.modelAndRunSettings} theme={theme}>
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 4 }}>
        <Text style={[styles.muted, { paddingHorizontal: 12, paddingBottom: 6 }]}>
          {t.modelAndRunSettingsHint}
        </Text>
        {profileLabel ? (
          <Pressable accessibilityRole="button" style={styles.modalRow} onPress={onOpenProfile}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{t.profile}</Text>
              <Text numberOfLines={1} style={styles.muted}>{profileLabel}</Text>
            </View>
            <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" style={styles.modalRow} onPress={onOpenModel}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{t.model}</Text>
            <Text numberOfLines={1} style={styles.muted}>
              {currentModelLabel}
            </Text>
          </View>
          <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
        </Pressable>
        {targetThinkingOptions.length > 0 ? (
          <Pressable accessibilityRole="button" style={styles.modalRow} onPress={onOpenThinking}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                {t.thinkingLabel}
              </Text>
              <Text style={styles.muted}>{thinkingChipLabel}</Text>
            </View>
            <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : null}
        {controlsReady && modeCatalog.length > 0 ? (
          <Pressable accessibilityRole="button" style={styles.modalRow} onPress={onOpenMode}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                {t.modeLabel}
              </Text>
              <Text style={styles.muted}>{currentModeLabel}</Text>
            </View>
            <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : null}
        {controlsReady
          ? featureCatalog.map((feature) => (
              <FeatureControl
                key={feature.id}
                feature={feature}
                value={featureValues[feature.id] ?? feature.value}
                variant="row"
                theme={theme}
                styles={styles}
                onToggle={onToggleFeature}
                onOpen={onOpenFeature}
              />
            ))
          : null}
      </ScrollView>
    </OverlaySheet>
  );
}

export function ThinkingSheet({
  open,
  onClose,
  theme,
  styles,
  targetMatchesMain,
  mainThinkingLabel,
  thinkingChoice,
  targetThinkingOptions,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  theme: PluginTheme;
  styles: PanelStyles;
  targetMatchesMain: boolean;
  mainThinkingLabel: string | null;
  thinkingChoice: ThinkingChoice;
  targetThinkingOptions: ThinkingOption[];
  onSelect: (choice: ThinkingChoice) => void;
}) {
  const t = useT();
  return (
    <OverlaySheet open={open} onClose={onClose} title={t.thinkingSheet} theme={theme}>
      <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 4 }}>
        <Text style={[styles.muted, { paddingHorizontal: 12, paddingBottom: 6 }]}>
          {t.thinkingSheetHint}
        </Text>
        {targetMatchesMain ? (
          <Pressable
            accessibilityRole="button"
            style={styles.modalRow}
            onPress={() => onSelect({ mode: "follow" })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                {t.followMain}
                {mainThinkingLabel ? `（${mainThinkingLabel}）` : ""}
              </Text>
              <Text style={styles.muted}>{t.thinkingFollowHint}</Text>
            </View>
            {thinkingChoice.mode === "follow" ? (
              <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
            ) : null}
          </Pressable>
        ) : null}
        {!targetMatchesMain ? (
          <Pressable
            accessibilityRole="button"
            style={styles.modalRow}
            onPress={() => onSelect({ mode: "option", id: null })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                {t.thinkingDefault}
              </Text>
              <Text style={styles.muted}>{t.thinkingDefaultHint}</Text>
            </View>
            {thinkingChoice.mode === "option" && thinkingChoice.id === null ? (
              <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
            ) : null}
          </Pressable>
        ) : null}
        {targetThinkingOptions.map((option) => {
          const active = thinkingChoice.mode === "option" && thinkingChoice.id === option.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              style={styles.modalRow}
              onPress={() => onSelect({ mode: "option", id: option.id })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                  {option.label}
                </Text>
                {option.description ? <Text style={styles.muted}>{option.description}</Text> : null}
              </View>
              {active ? <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </OverlaySheet>
  );
}

export function ModeSheet({
  open,
  onClose,
  theme,
  styles,
  modeCatalog,
  selectedModeId,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  theme: PluginTheme;
  styles: PanelStyles;
  modeCatalog: ProviderModeLike[];
  selectedModeId: string | null;
  onSelect: (modeId: string | null) => void;
}) {
  const t = useT();
  return (
    <OverlaySheet open={open} onClose={onClose} title={t.modeSheet} theme={theme}>
      <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 4 }}>
        <Text style={[styles.muted, { paddingHorizontal: 12, paddingBottom: 6 }]}>
          {t.modeSheetHint}
        </Text>
        <Pressable
          accessibilityRole="button"
          style={styles.modalRow}
          onPress={() => onSelect(null)}
        >
          <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>
            {t.providerDefault}
          </Text>
          {selectedModeId === null ? (
            <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
          ) : null}
        </Pressable>
        {modeCatalog.map((mode) => (
          <Pressable
            key={mode.id}
            accessibilityRole="button"
            style={styles.modalRow}
            onPress={() => onSelect(mode.id)}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{mode.label}</Text>
              {mode.description ? <Text style={styles.muted}>{mode.description}</Text> : null}
            </View>
            {selectedModeId === mode.id ? (
              <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
            ) : null}
          </Pressable>
        ))}
      </ScrollView>
    </OverlaySheet>
  );
}

export function FeatureSheet({
  open,
  onClose,
  theme,
  styles,
  feature,
  featureValues,
  onSelectOption,
}: {
  open: boolean;
  onClose: () => void;
  theme: PluginTheme;
  styles: PanelStyles;
  feature: ProviderFeatureLike | null;
  featureValues: Record<string, unknown>;
  onSelectOption: (featureId: string, optionId: string) => void;
}) {
  const t = useT();
  return (
    <OverlaySheet
      open={open}
      onClose={onClose}
      title={feature?.label ?? t.providerDefault}
      theme={theme}
    >
      <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 4 }}>
        {feature?.description ? (
          <Text style={[styles.muted, { paddingHorizontal: 12, paddingBottom: 6 }]}>
            {feature.description}
          </Text>
        ) : null}
        {feature?.type === "select"
          ? feature.options.map((option) => {
              const current = featureValues[feature.id] ?? feature.value;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  style={styles.modalRow}
                  onPress={() => onSelectOption(feature.id, option.id)}
                >
                  <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>
                    {option.label}
                  </Text>
                  {current === option.id ? (
                    <Text style={{ color: theme.colors.accent, fontSize: 13 }}>✓</Text>
                  ) : null}
                </Pressable>
              );
            })
          : null}
      </ScrollView>
    </OverlaySheet>
  );
}

export function RenameSheet({
  target,
  onClose,
  onSave,
  theme,
  styles,
}: {
  target: ThreadView | null;
  onClose: () => void;
  onSave: (target: ThreadView, title: string) => Promise<boolean>;
  theme: PluginTheme;
  styles: PanelStyles;
}) {
  const t = useT();
  const [text, setText] = useState("");

  useEffect(() => {
    if (target) setText(stripThreadPrefix(target.title));
  }, [target?.id]);

  const save = async () => {
    const title = text.trim();
    if (!target || !title) return;
    if (await onSave(target, title)) onClose();
  };

  return (
    <OverlaySheet open={target !== null} onClose={onClose} title={t.renameSheet} theme={theme}>
      <View style={{ gap: 10 }}>
        <TextInput
          style={[styles.input, { minHeight: 34, maxHeight: 34 }]}
          value={text}
          onChangeText={setText}
          placeholder={t.threadNamePlaceholder}
          placeholderTextColor={theme.colors.foregroundMuted}
        />
        <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
          <Pressable accessibilityRole="button" style={styles.chip} onPress={onClose}>
            <Text style={styles.muted}>{t.cancel}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => void save()}>
            <Text style={{ color: theme.colors.accentForeground, fontSize: 12, fontWeight: "600" }}>
              {t.save}
            </Text>
          </Pressable>
        </View>
      </View>
    </OverlaySheet>
  );
}

export function QueueSheet({
  open,
  onClose,
  theme,
  styles,
  items,
  busyId,
  onWithdraw,
  onPromote,
}: {
  open: boolean;
  onClose: () => void;
  theme: PluginTheme;
  styles: PanelStyles;
  items: QueuedMessageItem[];
  busyId: string | null;
  onWithdraw: (item: QueuedMessageItem) => void;
  onPromote: (item: QueuedMessageItem) => void;
}) {
  const t = useT();
  return (
    <OverlaySheet open={open} onClose={onClose} title={t.queueSheet} theme={theme}>
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 6 }}>
        <Text style={[styles.muted, { paddingHorizontal: 4, paddingBottom: 4 }]}>
          {t.queueSheetHint}
        </Text>
        {items.length === 0 ? <Text style={styles.muted}>{t.queueEmpty}</Text> : null}
        {items.map((item) => {
          const busy = busyId === item.id;
          const disabled = busy;
          return (
            <View
              key={item.id}
              style={[styles.modalRow, { flexDirection: "column", alignItems: "stretch", gap: 6 }]}
            >
              <Text numberOfLines={2} style={{ color: theme.colors.foreground, fontSize: 12.5 }}>
                {item.text}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={styles.muted}>
                  {item.attachmentCount > 0
                    ? `${t.queuedCount(1)} · ${item.attachmentCount}`
                    : t.queuedCount(1)}
                </Text>
                <View style={{ flex: 1 }} />
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled}
                  style={[styles.chip, disabled ? { opacity: 0.45 } : null]}
                  onPress={() => onWithdraw(item)}
                >
                  <Text style={styles.muted}>{t.queueWithdraw}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled}
                  style={[styles.chip, disabled ? { opacity: 0.45 } : null]}
                  onPress={() => onPromote(item)}
                >
                  <Text style={{ color: theme.colors.accent, fontSize: 11.5 }}>
                    {t.queuePromote}
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </OverlaySheet>
  );
}

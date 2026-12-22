import { type PluginSurfaceProps, useSettings, useTranslation } from "@getpaseo/plugin/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SettingsInput, SettingsSection, SettingsSelect, SettingsSwitch } from "./host-ui";
import { useProfiles } from "./use-profiles";
import { messages } from "./messages";
import { sidekickSettings, type SidekickSettings } from "../shared/settings";
import { PLUGIN_VERSION } from "../shared/meta";

type FieldKey = keyof SidekickSettings;

const intRanges: Partial<Record<FieldKey, { min: number; max: number }>> = {
  snapshotDepth: { min: 0, max: 50 },
  permissionTimeoutReadMin: { min: 0, max: 1440 },
  permissionTimeoutWriteMin: { min: 0, max: 1440 },
  maxConcurrentTotal: { min: 1, max: 16 },
};

export function SidekickSettingsScreen({ theme, layout }: Pick<PluginSurfaceProps, "theme" | "layout">) {
  const settings = useSettings(sidekickSettings);
  const { profiles, failed: profilesFailed } = useProfiles();
  const serverValues = settings.status === "ready" ? settings.values : null;
  const [draft, setDraft] = useState<SidekickSettings | null>(null);
  const draftRef = useRef<SidekickSettings | null>(null);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const syncedRevisionRef = useRef<string | null>(null);
  const revision = "revision" in settings ? settings.revision : null;
  const ready = settings.status === "ready" && (draft ?? serverValues) !== null;
  const values = draft ?? serverValues;

  const { t } = useTranslation(messages);

  const [saveError, setSaveError] = useState<string | null>(null);
  const [slowLoad, setSlowLoad] = useState(false);

  useEffect(() => {
    if (settings.status !== "loading") {
      setSlowLoad(false);
      return;
    }
    const timer = setTimeout(() => setSlowLoad(true), 8000);
    return () => clearTimeout(timer);
  }, [settings.status]);

  useEffect(() => {
    if (!serverValues || dirtyRef.current || savingRef.current) return;
    if (!revision || syncedRevisionRef.current === revision) return;
    syncedRevisionRef.current = revision;
    const next = { ...serverValues };
    draftRef.current = next;
    setDraft(next);
  }, [serverValues, revision]);

  const flush = async (): Promise<void> => {
    const next = draftRef.current;
    if (!next || settings.status !== "ready") return;
    savingRef.current = true;
    dirtyRef.current = false;
    try {
      const saved = await settings.save(next, settings.revision);
      if (!saved) dirtyRef.current = true;
      setSaveError(null);
    } catch (error) {
      dirtyRef.current = true;
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      savingRef.current = false;
    }
  };
  flushRef.current = flush;

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (dirtyRef.current) void flushRef.current();
    };
  }, []);

  const save = (patch: Partial<SidekickSettings>) => {
    const current = draftRef.current;
    if (!ready || !current) return;
    const next = { ...current, ...patch } as SidekickSettings;
    draftRef.current = next;
    setDraft(next);
    dirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flushRef.current();
    }, 600);
  };

  const saveDebounced = (key: FieldKey, value: unknown) => {
    save({ [key]: value } as Partial<SidekickSettings>);
  };

  const saveInt = (key: FieldKey, raw: string) => {
    const range = intRanges[key];
    const parsed = Number.parseInt(raw.trim(), 10);
    if (Number.isNaN(parsed)) return;
    const clamped = range ? Math.min(range.max, Math.max(range.min, parsed)) : parsed;
    saveDebounced(key, clamped);
  };

  const saveText = (key: FieldKey, raw: string) => {
    saveDebounced(key, raw);
  };

  const styles = useMemo(
    () => ({
      screen: {
        flexGrow: 1,
        backgroundColor: theme.colors.surface0,
        padding: layout.compact ? 12 : 20,
        gap: 12,
      },
      error: { color: theme.colors.statusDanger, fontSize: layout.compact ? 12 : 13 },
      hint: { color: theme.colors.foregroundMuted, fontSize: layout.compact ? 11 : 12 },
    }),
    [theme, layout.compact],
  );

  if (settings.status !== "ready" || !values) {
    const failed = settings.status === "error" || settings.status === "invalid";
    const pendingText = slowLoad ? t("set.slowLoad") : t("set.loading");
    const label = settings.status === "invalid" ? t("set.invalid") : t("set.loadFailed");
    return (
      <View style={styles.screen}>
        <Text style={failed ? styles.error : styles.hint}>
          {failed ? label + settings.error : pendingText}
        </Text>
        {failed || slowLoad ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void settings.reload()}
            style={{ alignSelf: "flex-start", paddingVertical: 10 }}
          >
            <Text style={{ color: theme.colors.accent }}>{t("set.retry")}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const errorMessage = saveError ?? settings.saveError;
  const profileOptions = (profiles ?? []).map((profile) => ({
    label: profile.name + " · " + profile.provider,
    value: profile.id,
  }));
  if (values.defaultProfileId && !profileOptions.some((option) => option.value === values.defaultProfileId)) {
    profileOptions.unshift({
      label: t(profiles || profilesFailed ? "profileUnavailable" : "set.loading"),
      value: values.defaultProfileId,
    });
  }

  return (
    <View style={styles.screen}>
      {errorMessage ? <Text style={styles.error}>{`${t("set.saveFailed")}${errorMessage}`}</Text> : null}

      <SettingsSection title={t("set.newDefaults")} info={t("set.newDefaultsHint")}>
        <SettingsSelect
          label={t("set.defaultProfile")}
          hint={profilesFailed ? t("profilesFailed") : t("set.defaultProfileHint")}
          value={values.defaultProfileId}
          options={[
            { label: t("set.useDefaultModel"), value: "" },
            ...profileOptions,
          ]}
          onValueChange={(defaultProfileId) => save({ defaultProfileId })}
        />
        <SettingsInput
          label={t("set.defaultModel")}
          hint={t("set.defaultModelHint")}
          initialValue={values.defaultModel}
          onChangeText={(text) => saveText("defaultModel", text)}
        />
        <SettingsSwitch
          label={t("set.rememberModelConfig")}
          hint={t("set.rememberModelConfigHint")}
          value={values.rememberModelConfig}
          onValueChange={(value) => save({ rememberModelConfig: value })}
        />
      </SettingsSection>

      <SettingsSection title={t("set.context")} info={t("set.contextHint")}>
        <SettingsSelect
          label={t("set.snapshotDepth")}
          value={String(values.snapshotDepth)}
          options={[
            { label: t("set.snapOff"), value: "0" },
            { label: t("set.snap6"), value: "6" },
            { label: t("set.snap12"), value: "12" },
            { label: t("set.snap30"), value: "30" },
            { label: t("set.snap50"), value: "50" },
          ]}
          onValueChange={(value) => save({ snapshotDepth: Number.parseInt(value, 10) })}
        />
        <SettingsSwitch
          label={t("set.actionDigest")}
          hint={t("set.actionDigestHint")}
          value={values.includeActionDigest}
          onValueChange={(value) => save({ includeActionDigest: value })}
        />
        <SettingsSelect
          label={t("set.fallbackMode")}
          value={values.contextFallback}
          options={[
            { label: t("set.fallbackAuto"), value: "auto" },
            { label: t("set.off"), value: "off" },
          ]}
          onValueChange={(value) => save({ contextFallback: value })}
        />
      </SettingsSection>

      <SettingsSection title={t("set.threads")}>
        <SettingsSwitch
          label={t("set.attachMain")}
          hint={t("set.attachMainHint")}
          value={values.attachToMain}
          onValueChange={(value) => save({ attachToMain: value })}
        />
        <SettingsSwitch
          label={t("set.aiTitles")}
          hint={t("set.aiTitlesHint")}
          value={values.aiTitles}
          onValueChange={(value) => save({ aiTitles: value })}
        />
        <SettingsInput
          label={t("set.titleModel")}
          hint={t("set.titleModelHint")}
          initialValue={values.titleModel}
          onChangeText={(text) => saveText("titleModel", text)}
        />
        <SettingsSelect
          label={t("set.busySend")}
          hint={t("set.busySendHint")}
          value={values.busySendBehavior}
          options={[
            { label: t("set.busyQueue"), value: "queue" },
            { label: t("set.busyInterrupt"), value: "interrupt" },
          ]}
          onValueChange={(value) =>
            save({ busySendBehavior: value as SidekickSettings["busySendBehavior"] })
          }
        />
        <SettingsSelect
          label={t("set.mobileEnter")}
          hint={t("set.mobileEnterHint")}
          value={values.mobileEnterBehavior}
          options={[
            { label: t("set.mobileEnterNewline"), value: "newline" },
            { label: t("set.mobileEnterSend"), value: "send" },
          ]}
          onValueChange={(value) =>
            save({
              mobileEnterBehavior: value as SidekickSettings["mobileEnterBehavior"],
            })
          }
        />
      </SettingsSection>

      <SettingsSection title={t("set.notifications")}>
        <SettingsSwitch
          label={t("set.notifyFinish")}
          hint={t("set.notifyFinishHint")}
          value={values.notifyOnFinish}
          onValueChange={(value) => save({ notifyOnFinish: value })}
        />
        <SettingsSwitch
          label={t("set.notifyPermission")}
          hint={t("set.notifyPermissionHint")}
          value={values.notifyOnPermission}
          onValueChange={(value) => save({ notifyOnPermission: value })}
        />
      </SettingsSection>

      <SettingsSection title={t("set.permissions")}>
        <SettingsSelect
          label={t("set.permPolicy")}
          value={values.permissionPolicy}
          options={[
            { label: t("set.permFollow"), value: "follow" },
            { label: t("set.permAsk"), value: "ask" },
            { label: t("set.permReadOnly"), value: "allow-readonly" },
            { label: t("set.permDeny"), value: "deny-all" },
          ]}
          onValueChange={(value) => save({ permissionPolicy: value })}
        />
        <SettingsInput
          label={t("set.permTimeoutRead")}
          hint={t("set.permTimeoutHint")}
          initialValue={String(values.permissionTimeoutReadMin)}
          onChangeText={(text) => saveInt("permissionTimeoutReadMin", text)}
        />
        <SettingsInput
          label={t("set.permTimeoutWrite")}
          hint={t("set.permTimeoutHint")}
          initialValue={String(values.permissionTimeoutWriteMin)}
          onChangeText={(text) => saveInt("permissionTimeoutWriteMin", text)}
        />
      </SettingsSection>

      <SettingsSection title={t("set.concurrency")}>
        <SettingsInput
          label={t("set.maxTotal")}
          initialValue={String(values.maxConcurrentTotal)}
          onChangeText={(text) => saveInt("maxConcurrentTotal", text)}
        />
        <SettingsSwitch
          label={t("set.expCancel")}
          hint={t("set.expCancelHint")}
          value={values.experimentalCancel}
          onValueChange={(value) => save({ experimentalCancel: value })}
        />
      </SettingsSection>

      <SettingsSection title={t("set.about")}>
        <Text style={styles.hint}>{t("set.aboutVersion", { version: PLUGIN_VERSION })}</Text>
        <Text style={styles.hint}>{t("set.aboutDesc")}</Text>
      </SettingsSection>
    </View>
  );
}

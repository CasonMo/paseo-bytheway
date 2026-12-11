import { useAgent, useComposers, usePaseo } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type ThreadMode, type ThreadView } from "../../shared/contracts";
import {
  agentFeatureValues,
  defaultProviderModeId,
  sameFeatureValues,
  sanitizeFeatureValues,
  scalarFeatureValues,
  threadModeForProviderMode,
} from "../../shared/controls";
import {
  modelConfigKey,
  resolveRememberedModelConfig,
  splitModel,
} from "../../shared/model-configs";
import {
  resolveThinkingRequest,
  thinkingChoiceForModelTarget,
  type ThinkingChoice,
} from "../../shared/thinking";
import { useToast } from "../host-ui";
import { useT } from "../i18n";
import { messageOf } from "../errors";
import { bythewayError } from "../../shared/errors";
import type { ThinkingOption } from "./types";
import { useModelMemory } from "./use-model-memory";
import { useProviderCatalog } from "./use-provider-catalog";
import { useThreadControlCatalog } from "./use-thread-controls";

const NO_THINKING_OPTIONS: ThinkingOption[] = [];

interface MainRuntime {
  modeId: string | null;
  featureValues: Record<string, unknown>;
}

export function useModelControls(input: {
  agentId: string;
  selected: ThreadView | null;
  selectedId: string | null | undefined;
  rememberModelConfig: boolean;
  running: boolean;
}) {
  const { agentId, selected, selectedId, rememberModelConfig, running } = input;
  const paseo = usePaseo();
  const t = useT();
  const toast = useToast();

  const mainAgent = useAgent(agentId, (value) => ({
    title: value.title,
    provider: value.provider,
    model: value.model,
    cwd: value.cwd,
    currentModeId: value.currentModeId,
    thinkingOptionId: value.thinkingOptionId,
  }));
  const [mainRuntime, setMainRuntime] = useState<MainRuntime | null>(null);
  const mainCwd = mainAgent?.cwd;

  useEffect(() => {
    let cancelled = false;
    const handle = paseo.agents.ref(agentId);
    const apply = (agent: {
      currentModeId?: string | null;
      features?: ReadonlyArray<{ id: string; value?: boolean | string | null }> | null;
      options?: Record<string, unknown> | null;
    }) => {
      if (cancelled) return;
      setMainRuntime({
        modeId: agent.currentModeId ?? null,
        featureValues: agentFeatureValues(agent),
      });
    };
    void handle
      .refresh()
      .then((snapshot) => {
        if (snapshot) apply(snapshot.agent);
      })
      .catch(() => {});
    const unsubscribe = handle.subscribe((update) => {
      if (update.kind !== "remove") apply(update.agent);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [paseo, agentId]);

  const { providerCatalog, pickerProvider, setPickerProvider } = useProviderCatalog(
    mainAgent?.provider,
  );
  const { rememberedModelConfigs, loadModelConfigs } = useModelMemory(rememberModelConfig);

  const [modelOverride, setModelOverride] = useState<string | null>(null);
  const [thinkingChoice, setThinkingChoice] = useState<ThinkingChoice>({ mode: "follow" });
  const [thinkingModalOpen, setThinkingModalOpen] = useState(false);
  const [selectedModeId, setSelectedModeId] = useState<string | null>(null);
  const [featureValues, setFeatureValues] = useState<Record<string, unknown>>({});
  const [modeTouched, setModeTouched] = useState(false);
  const [featuresTouched, setFeaturesTouched] = useState(false);
  const [modeModalOpen, setModeModalOpen] = useState(false);
  const [featureModalId, setFeatureModalId] = useState<string | null>(null);
  const restoredModelKeyRef = useRef<string | null>(null);
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [runSettingsOpen, setRunSettingsOpen] = useState(false);

  const composerSelector = useMemo(
    () => ({ agentId: selected?.agentId ?? "" }),
    [selected?.agentId],
  );
  const threadComposer = useComposers(composerSelector)[0] ?? null;

  useEffect(() => {
    setModelOverride(null);
    setModeTouched(false);
    setFeaturesTouched(false);
    restoredModelKeyRef.current = null;
  }, [selectedId]);

  const splitOverride = modelOverride ? splitModel(modelOverride) : null;
  const providerLocked = selected != null;
  const lockedProvider = selected?.provider ?? null;
  const modelChangedSameProvider =
    selected != null &&
    splitOverride != null &&
    splitOverride.provider === selected.provider &&
    splitOverride.model !== selected.model;
  const modelChangedOtherProvider =
    selected != null &&
    splitOverride != null &&
    splitOverride.provider != null &&
    splitOverride.provider !== selected.provider;
  const targetProvider = providerLocked
    ? (splitOverride?.provider ?? selected?.provider ?? null)
    : (splitOverride?.provider ?? mainAgent?.provider ?? null);
  const targetModel = providerLocked
    ? (splitOverride?.model ?? selected?.model ?? "")
    : (splitOverride?.model ?? mainAgent?.model ?? "");
  const targetMatchesMain =
    Boolean(mainAgent?.provider) &&
    targetProvider === mainAgent?.provider &&
    targetModel === (mainAgent?.model ?? "");
  const targetModelOption = providerCatalog
    .find((entry) => entry.id === targetProvider)
    ?.models.find((model) => model.id === targetModel);
  const targetThinkingOptions = targetModelOption?.thinkingOptions ?? NO_THINKING_OPTIONS;
  const mainModelOption = providerCatalog
    .find((entry) => entry.id === mainAgent?.provider)
    ?.models.find((model) => model.id === (mainAgent?.model ?? ""));
  const mainThinkingOptionId =
    mainAgent?.thinkingOptionId ??
    mainModelOption?.defaultThinkingOptionId ??
    mainModelOption?.thinkingOptions?.find((option) => option.isDefault)?.id ??
    null;
  const mainThinkingLabel =
    mainModelOption?.thinkingOptions?.find((option) => option.id === mainThinkingOptionId)?.label ??
    mainThinkingOptionId;

  useEffect(() => {
    if (!selectedId) {
      setThinkingChoice({ mode: "follow" });
      return;
    }
    if (!selected) return;
    if (selected.thinkingOptionId) {
      setThinkingChoice({ mode: "option", id: selected.thinkingOptionId });
    } else {
      setThinkingChoice(thinkingChoiceForModelTarget(targetMatchesMain));
    }
  }, [
    selectedId,
    selected?.thinkingOptionId,
    selected?.provider,
    selected?.model,
    mainAgent?.provider,
    mainAgent?.model,
  ]);

  const targetKey = targetProvider && targetModel ? `${targetProvider}/${targetModel}` : null;
  const thinkingDraftOptionId =
    thinkingChoice.mode === "follow"
      ? targetMatchesMain
        ? mainThinkingOptionId
        : null
      : thinkingChoice.id;
  const { modeCatalog, featureCatalog, controlsKey } = useThreadControlCatalog({
    paseo,
    targetProvider,
    targetModel,
    mainCwd,
    selectedModeId,
    thinkingDraftOptionId,
    setFeatureValues,
  });

  const selectedFeatureValuesKey = JSON.stringify(
    Object.entries(selected?.featureValues ?? {}).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );

  useEffect(() => {
    if (!selected) return;
    setSelectedModeId(selected.modeId ?? null);
    setFeatureValues(selected.featureValues ?? {});
    setModeTouched(false);
    setFeaturesTouched(false);
  }, [selectedId, selected?.modeId, selectedFeatureValuesKey]);

  useEffect(() => {
    if (selected) return;
    const currentKey =
      targetProvider && targetModel ? modelConfigKey(targetProvider, targetModel) : null;
    if (currentKey && restoredModelKeyRef.current === currentKey) return;
    if (modeTouched || featuresTouched) return;
    const followMain = targetMatchesMain;
    setSelectedModeId(
      followMain ? (mainRuntime?.modeId ?? mainAgent?.currentModeId ?? null) : null,
    );
    setFeatureValues(followMain ? (mainRuntime?.featureValues ?? {}) : {});
    setModeTouched(false);
    setFeaturesTouched(false);
  }, [
    selectedId,
    targetMatchesMain,
    mainRuntime,
    mainAgent?.currentModeId,
    targetProvider,
    targetModel,
    modeTouched,
    featuresTouched,
  ]);

  const thinkingOptionLabel = (id: string | null): string => {
    if (id === null) return t.thinkingDefault;
    return targetThinkingOptions.find((option) => option.id === id)?.label ?? id;
  };
  const thinkingChipLabel =
    thinkingChoice.mode === "follow"
      ? `${t.thinkingFollow}${mainThinkingLabel ? ` · ${mainThinkingLabel}` : ""}`
      : thinkingOptionLabel(thinkingChoice.id);

  const controlsReady = controlsKey === targetKey;

  useEffect(() => {
    if (!controlsReady || modeCatalog.length === 0) return;
    if (selectedModeId !== null && !modeCatalog.some((mode) => mode.id === selectedModeId)) {
      setSelectedModeId(null);
      setModeTouched(true);
    }
  }, [controlsReady, modeCatalog, selectedModeId]);

  useEffect(() => {
    if (!controlsReady || targetThinkingOptions.length === 0) return;
    if (
      thinkingChoice.mode === "option" &&
      thinkingChoice.id !== null &&
      !targetThinkingOptions.some((option) => option.id === thinkingChoice.id)
    ) {
      setThinkingChoice({ mode: "option", id: null });
    }
  }, [controlsReady, targetThinkingOptions, thinkingChoice]);

  const currentMode = modeCatalog.find((mode) => mode.id === selectedModeId) ?? null;
  const currentModeLabel = currentMode?.label ?? selectedModeId ?? t.providerDefault;
  const requestThreadMode: ThreadMode =
    selected?.mode ?? (currentMode ? threadModeForProviderMode(currentMode) : "work");
  const modeControlChanged =
    selected?.state === "open" && (selectedModeId ?? null) !== (selected.modeId ?? null);
  const featureControlChanged =
    selected?.state === "open" &&
    controlsReady &&
    !sameFeatureValues(featureValues, selected?.featureValues ?? {});
  const controlsChanged = modeControlChanged || featureControlChanged;
  const featureModal =
    featureModalId === null
      ? null
      : (featureCatalog.find((feature) => feature.id === featureModalId) ?? null);

  // 同一 Provider 换模型/思考/Mode/Features = 原地经 composer 应用；跨 Provider 仅新线程可用
  const willContinue =
    Boolean(selected) && selected?.state === "open" && !modelChangedOtherProvider;
  const thinkingRequest = resolveThinkingRequest(
    thinkingChoice,
    mainThinkingOptionId,
    targetMatchesMain,
    selected?.thinkingOptionId,
  );
  const thinkingWillChange = selected?.state === "open" && thinkingRequest !== undefined;

  const hintText = running
    ? null
    : selected && selected.state === "stopped"
      ? t.willRebuild
      : selected && selected.state === "open" && modelChangedOtherProvider
        ? t.willNewThreadChanged
        : selected && selected.state === "open" && modelChangedSameProvider
          ? t.willSwitchModel(splitOverride?.model ?? "")
          : selected && thinkingWillChange
            ? t.willSwitchThinking(
                thinkingRequest === null
                  ? t.thinkingDefault
                  : (targetThinkingOptions.find((option) => option.id === thinkingRequest)?.label ??
                      thinkingRequest ??
                      ""),
              )
            : selected && controlsChanged
              ? t.willSwitchControls
              : !selected
                ? t.willNewThread
                : null;

  const followNewThreadConfig = !selected && targetMatchesMain;
  const sentModeId = followNewThreadConfig && !modeTouched ? undefined : selectedModeId;
  const sentFeatureValues =
    controlsReady && !(followNewThreadConfig && !featuresTouched)
      ? scalarFeatureValues(featureValues)
      : undefined;
  const defaultTargetThinkingId =
    targetModelOption?.defaultThinkingOptionId ??
    targetThinkingOptions.find((option) => option.isDefault)?.id ??
    null;

  const applyThreadConfig = useCallback(async (): Promise<void> => {
    if (!selected || selected.state !== "open" || !willContinue) return;
    if (!modelChangedSameProvider && !thinkingWillChange && !controlsChanged) return;
    if (!threadComposer) {
      throw bythewayError(
        "control-switch-failed",
        "运行配置切换失败：无法连接该侧聊 agent，请刷新后重试",
      );
    }
    try {
      if (modelChangedSameProvider) await threadComposer.setModel(targetModel);
      if (thinkingWillChange) {
        const thinkingId = thinkingRequest ?? defaultTargetThinkingId;
        if (!(modelChangedSameProvider && thinkingId === null)) {
          await threadComposer.setThinking(thinkingId as unknown as string);
        }
      }
      if (modeControlChanged) {
        const modeId = selectedModeId ?? defaultProviderModeId(modeCatalog);
        if (!modeId) {
          throw bythewayError("provider-mode-missing", "无法解析 provider 默认模式");
        }
        await threadComposer.setMode(modeId);
      }
      if (featureControlChanged) {
        await threadComposer.setOptions(
          featureValues as Parameters<typeof threadComposer.setOptions>[0],
        );
      }
    } catch (error) {
      throw bythewayError("control-switch-failed", `运行配置切换失败：${messageOf(error)}`);
    }
  }, [
    selected,
    willContinue,
    modelChangedSameProvider,
    thinkingWillChange,
    controlsChanged,
    threadComposer,
    targetModel,
    thinkingRequest,
    defaultTargetThinkingId,
    modeControlChanged,
    selectedModeId,
    modeCatalog,
    featureControlChanged,
    featureValues,
  ]);

  const openModelPicker = useCallback(async () => {
    await loadModelConfigs();
    const preferred =
      (providerLocked ? lockedProvider : null) ??
      splitOverride?.provider ??
      selected?.provider ??
      mainAgent?.provider ??
      providerCatalog[0]?.id ??
      null;
    setPickerProvider(preferred);
    setModelModalOpen(true);
  }, [
    loadModelConfigs,
    mainAgent?.provider,
    splitOverride?.provider,
    providerCatalog,
    providerLocked,
    lockedProvider,
    selected?.provider,
  ]);

  const applyModelSelection = useCallback(
    (provider: string, model: string, matchesMain: boolean) => {
      setModelOverride(`${provider}/${model}`);
      const modelOption = providerCatalog
        .find((entry) => entry.id === provider)
        ?.models.find((entry) => entry.id === model);
      const key = modelConfigKey(provider, model);
      const saved = rememberModelConfig && key ? rememberedModelConfigs[key] : undefined;
      const restored = resolveRememberedModelConfig(
        saved,
        modelOption?.thinkingOptions ?? [],
        matchesMain,
      );
      restoredModelKeyRef.current = restored && key ? key : null;
      if (restored) {
        const nextFeatureValues =
          key === targetKey && controlsReady
            ? sanitizeFeatureValues(restored.featureValues, featureCatalog)
            : restored.featureValues;
        setThinkingChoice(restored.thinkingChoice);
        setSelectedModeId(restored.modeId);
        setFeatureValues({ ...nextFeatureValues });
        setModeTouched(true);
        setFeaturesTouched(true);
        toast.show(t.modelConfigRestored, { variant: "info" });
      } else {
        setThinkingChoice(thinkingChoiceForModelTarget(matchesMain));
        setSelectedModeId(
          matchesMain ? (mainRuntime?.modeId ?? mainAgent?.currentModeId ?? null) : null,
        );
        setFeatureValues(matchesMain ? (mainRuntime?.featureValues ?? {}) : {});
        setModeTouched(false);
        setFeaturesTouched(false);
      }
      setModelModalOpen(false);
    },
    [
      providerCatalog,
      rememberModelConfig,
      rememberedModelConfigs,
      mainRuntime,
      mainAgent?.currentModeId,
      targetKey,
      controlsReady,
      featureCatalog,
      toast,
      t,
    ],
  );

  const followMainModel = useCallback(() => {
    setModelOverride(null);
    restoredModelKeyRef.current = null;
    setThinkingChoice(thinkingChoiceForModelTarget(true));
    setSelectedModeId(mainRuntime?.modeId ?? mainAgent?.currentModeId ?? null);
    setFeatureValues(mainRuntime?.featureValues ?? {});
    setModeTouched(false);
    setFeaturesTouched(false);
    setModelModalOpen(false);
  }, [mainRuntime, mainAgent?.currentModeId]);

  const selectThinking = useCallback((choice: ThinkingChoice) => {
    setThinkingChoice(choice);
    setThinkingModalOpen(false);
  }, []);

  const openThinking = useCallback(() => {
    setRunSettingsOpen(false);
    setThinkingModalOpen(true);
  }, []);

  const selectMode = useCallback((modeId: string | null) => {
    setSelectedModeId(modeId);
    if (modeId !== null) setModeTouched(true);
    setModeModalOpen(false);
  }, []);

  const openMode = useCallback(() => {
    setRunSettingsOpen(false);
    setModeModalOpen(true);
  }, []);

  const selectFeatureOption = useCallback((featureId: string, optionId: string) => {
    setFeaturesTouched(true);
    setFeatureValues((values) => ({ ...values, [featureId]: optionId }));
    setFeatureModalId(null);
  }, []);

  const openFeature = useCallback((featureId: string) => {
    setRunSettingsOpen(false);
    setFeatureModalId(featureId);
  }, []);

  const toggleFeature = useCallback((featureId: string, active: boolean) => {
    setFeaturesTouched(true);
    setFeatureValues((values) => ({ ...values, [featureId]: !active }));
  }, []);

  return {
    mainAgent,
    providerCatalog,
    pickerProvider,
    setPickerProvider,
    providerLocked,
    lockedProvider,
    rememberedModelConfigs,
    modelOverride,
    currentModelLabel: modelOverride ?? selected?.model ?? mainAgent?.model ?? t.followMain,
    targetProvider,
    targetThinkingOptions,
    targetMatchesMain,
    mainThinkingLabel,
    thinkingChoice,
    thinkingChipLabel,
    currentModeLabel,
    selectedModeId,
    controlsReady,
    modeCatalog,
    featureCatalog,
    featureValues,
    featureModal,
    requestThreadMode,
    willContinue,
    thinkingRequest,
    hintText,
    sentModeId,
    sentFeatureValues,
    applyThreadConfig,
    openModelPicker,
    applyModelSelection,
    followMainModel,
    selectThinking,
    openThinking,
    selectMode,
    openMode,
    selectFeatureOption,
    openFeature,
    toggleFeature,
    modelModalOpen,
    setModelModalOpen,
    runSettingsOpen,
    setRunSettingsOpen,
    thinkingModalOpen,
    setThinkingModalOpen,
    modeModalOpen,
    setModeModalOpen,
    featureModalId,
    setFeatureModalId,
    reloadModelConfigs: loadModelConfigs,
  };
}

import { useRpc, type usePaseo } from "@getpaseo/plugin/client";
import { profileFeatures, type ProfileView } from "../../shared/contracts";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import {
  mergeFeatureDefaults,
  type ProviderFeatureLike,
  type ProviderModeLike,
} from "../../shared/controls";

/** 加载目标 provider/model 的 modes/features，并在切换时合并默认值。 */
export function useThreadControlCatalog(input: {
  paseo: ReturnType<typeof usePaseo>;
  mainAgentId: string;
  profile: ProfileView | undefined;
  targetProvider: string | null;
  targetModel: string;
  mainCwd: string | undefined;
  selectedModeId: string | null;
  thinkingDraftOptionId: string | null;
  setFeatureValues: Dispatch<SetStateAction<Record<string, unknown>>>;
}): {
  modeCatalog: ProviderModeLike[];
  featureCatalog: ProviderFeatureLike[];
  controlsKey: string | null;
} {
  const {
    paseo,
    mainAgentId,
    profile,
    targetProvider,
    targetModel,
    mainCwd,
    selectedModeId,
    thinkingDraftOptionId,
    setFeatureValues,
  } = input;
  const listProfileFeatures = useRpc(profileFeatures);
  const [modeCatalog, setModeCatalog] = useState<ProviderModeLike[]>([]);
  const [featureCatalog, setFeatureCatalog] = useState<ProviderFeatureLike[]>([]);
  const [controlsKey, setControlsKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!targetProvider || !targetModel || !mainCwd) {
      setModeCatalog([]);
      setFeatureCatalog([]);
      setControlsKey(null);
      return;
    }
    setFeatureCatalog([]);
    setControlsKey(null);
    const load = async () => {
      const [modeResult, featureResult] = await Promise.all([
        paseo.providers.listModes(targetProvider).catch(() => null),
        (profile
          ? listProfileFeatures({
              id: profile.id,
              revision: profile.revision,
              mainAgentId,
              model: targetModel,
              modeId: selectedModeId,
              thinkingOptionId: thinkingDraftOptionId,
            })
          : paseo.providers.listFeatures({
              provider: `${targetProvider}/${targetModel}`,
              cwd: mainCwd,
              ...(selectedModeId ? { modeId: selectedModeId } : {}),
              ...(thinkingDraftOptionId ? { thinkingOptionId: thinkingDraftOptionId } : {}),
            })
        ).catch(() => null),
      ]);
      if (cancelled) return;
      setModeCatalog((modeResult?.modes ?? []) as ProviderModeLike[]);
      const features = (featureResult?.features ?? []) as ProviderFeatureLike[];
      setFeatureCatalog(features);
      if (!profile) setFeatureValues((current) => mergeFeatureDefaults(current, features));
      setControlsKey(`${targetProvider}/${targetModel}`);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    paseo,
    mainAgentId,
    profile?.revision,
    listProfileFeatures,
    targetProvider,
    targetModel,
    mainCwd,
    selectedModeId,
    thinkingDraftOptionId,
    setFeatureValues,
  ]);

  return { modeCatalog, featureCatalog, controlsKey };
}

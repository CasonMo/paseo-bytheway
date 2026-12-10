import { useRpc } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useState } from "react";
import {
  modelConfigsList,
  type RememberedModelConfigView,
} from "../../shared/contracts";

/** 按 provider/model 记住的 Mode/思考/Features；设置关闭时返回空表。 */
export function useModelMemory(rememberModelConfig: boolean): {
  rememberedModelConfigs: Record<string, RememberedModelConfigView>;
  loadModelConfigs: () => Promise<void>;
} {
  const modelConfigsRpc = useRpc(modelConfigsList);
  const [rememberedModelConfigs, setRememberedModelConfigs] = useState<
    Record<string, RememberedModelConfigView>
  >({});

  const loadModelConfigs = useCallback(async () => {
    if (!rememberModelConfig) {
      setRememberedModelConfigs({});
      return;
    }
    try {
      const result = await modelConfigsRpc({});
      setRememberedModelConfigs(result.configs);
    } catch {
      // Memory is optional; keep the current map when the daemon is unavailable.
    }
  }, [modelConfigsRpc, rememberModelConfig]);

  useEffect(() => {
    void loadModelConfigs();
  }, [loadModelConfigs]);

  return { rememberedModelConfigs, loadModelConfigs };
}

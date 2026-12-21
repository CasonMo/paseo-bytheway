import { usePaseo } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import type { ModelOption, ProviderCatalogEntry, ThinkingOption } from "./types";

interface ProviderModelLike {
  id: string;
  label: string;
  isSelectable?: boolean;
  isDefault?: boolean;
  thinkingOptions?: ThinkingOption[];
  defaultThinkingOptionId?: string;
}

function mapModelOptions(models: ProviderModelLike[] | undefined): ModelOption[] {
  return (models ?? [])
    .filter((model) => model.isSelectable !== false)
    .map((model) => ({
      id: model.id,
      isDefault: model.isDefault,
      label: model.label,
      thinkingOptions: model.thinkingOptions ?? [],
      ...(model.defaultThinkingOptionId
        ? { defaultThinkingOptionId: model.defaultThinkingOptionId }
        : {}),
    }));
}

/** 全部 provider/model 目录；失败时退回主会话 provider。 */
export function useProviderCatalog(mainProvider: string | undefined): {
  providerCatalog: ProviderCatalogEntry[];
  pickerProvider: string | null;
  setPickerProvider: (providerId: string | null) => void;
} {
  const paseo = usePaseo();
  const [providerCatalog, setProviderCatalog] = useState<ProviderCatalogEntry[]>([]);
  const [pickerProvider, setPickerProvider] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      type SnapshotEntry = {
        provider: string;
        label?: string;
        enabled?: boolean;
        status?: string;
        models?: ProviderModelLike[];
      };
      try {
        const result = await paseo.providers.snapshot();
        const entries = ((result as unknown as { entries?: SnapshotEntry[] }).entries ?? [])
          .filter((entry) => entry.enabled !== false && entry.status === "ready")
          .map((entry) => ({
            id: entry.provider,
            label: entry.label || entry.provider,
            models: mapModelOptions(entry.models),
          }))
          .filter((entry) => entry.models.length > 0);
        if (entries.length > 0) {
          if (!cancelled) setProviderCatalog(entries);
          return;
        }
        throw new Error("snapshot empty");
      } catch {
        if (!mainProvider) {
          if (!cancelled) setProviderCatalog([]);
          return;
        }
        try {
          const result = await paseo.providers.listModels(mainProvider);
          const models = mapModelOptions(result.models);
          if (!cancelled) {
            setProviderCatalog([{ id: mainProvider, label: mainProvider, models }]);
          }
        } catch {
          if (!cancelled) setProviderCatalog([]);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [paseo, mainProvider]);

  return { providerCatalog, pickerProvider, setPickerProvider };
}

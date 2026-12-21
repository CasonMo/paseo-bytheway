import type { ProfileView } from "./contracts";

export function profileModel(
  profile: ProfileView,
  main: { provider: string; model: string | null } | null | undefined,
  models: readonly { id: string; isDefault?: boolean; isSelectable?: boolean }[] = [],
): string {
  if (profile.model) return profile.model;
  if (main?.provider === profile.provider && main.model) return main.model;
  const available = models.filter((model) => model.isSelectable !== false);
  return available.find((model) => model.isDefault)?.id ?? available[0]?.id ?? "";
}

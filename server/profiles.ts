import { createHash } from "node:crypto";
import { profileViewSchema, type ProfileView } from "../shared/contracts";
import { bythewayError } from "../shared/errors";
import type { PaseoApi } from "./thread-metadata";

interface LaunchProfile {
  view: ProfileView;
  options: Record<string, unknown>;
  systemPrompt?: string;
}

export function profileUnavailable(): Error {
  return bythewayError(
    "profile-unavailable",
    "配置已变更或不可用，请重新选择 Profile 或模型，或在设置中清除默认 Profile。",
  );
}

// Keep prompts, routing notes and arbitrary provider options on the daemon.
export async function readProfiles(paseo: PaseoApi): Promise<Map<string, LaunchProfile>> {
  const { config } = await paseo.config.get().catch(() => {
    throw profileUnavailable();
  });
  const profiles = new Map<string, LaunchProfile>();
  for (const profile of config.agentProfiles ?? []) {
    const view = profileViewSchema.safeParse({
      id: profile.id,
      name: profile.name.trim(),
      provider: profile.provider.trim(),
      model: profile.model?.trim() ?? "",
      modeId: profile.modeId?.trim() || null,
      thinkingOptionId: profile.thinkingOptionId?.trim() || null,
      revision: createHash("sha256").update(JSON.stringify(profile)).digest("hex"),
    });
    if (!view.success || profiles.has(view.data.id)) continue;
    profiles.set(view.data.id, {
      view: view.data,
      options: { ...profile.featureValues, ...profile.options },
      systemPrompt: profile.systemPrompt?.trim(),
    });
  }
  return profiles;
}

export async function getProfile(paseo: PaseoApi, id: string, revision?: string) {
  const profile = (await readProfiles(paseo)).get(id);
  if (!profile || (revision && revision !== profile.view.revision)) throw profileUnavailable();
  return profile;
}

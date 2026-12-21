import { useRpc } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { profilesList, type ProfileView } from "../shared/contracts";

export function useProfiles(enabled = true, refreshKey = 0, draftVersion = 0) {
  const list = useRpc(profilesList);
  const [profiles, setProfiles] = useState<ProfileView[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setProfiles(null);
      return;
    }
    let cancelled = false;
    setFailed(false);
    void list({}).then(
      (result) => {
        if (!cancelled) setProfiles(result.profiles);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, refreshKey, draftVersion, list]);

  return { profiles, failed };
}

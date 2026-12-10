import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const SAVE_DEBOUNCE_MS = 300;

/** 防抖 + 临时文件 rename 的原子 JSON 存储。 */
export function createJsonStore<T>(
  file: string,
  snapshot: () => T,
  label: string,
): {
  scheduleSave(): void;
  flushSave(): Promise<void>;
} {
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let writeChain: Promise<void> = Promise.resolve();

  const writeSnapshot = async (): Promise<void> => {
    try {
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      await writeFile(tmp, JSON.stringify(snapshot()), "utf8");
      await rename(tmp, file);
    } catch (error) {
      console.error(`[bytheway] failed to persist ${label}`, error);
    }
  };

  const flushSave = (): Promise<void> => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    writeChain = writeChain.then(writeSnapshot, writeSnapshot);
    return writeChain;
  };

  const scheduleSave = (): void => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void flushSave();
    }, SAVE_DEBOUNCE_MS);
  };

  return { scheduleSave, flushSave };
}

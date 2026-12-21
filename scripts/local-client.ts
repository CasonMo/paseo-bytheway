import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createPaseoApi, type PaseoApi } from "@getpaseo/client";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";

export interface LocalClient {
  daemon: DaemonClient;
  client: PaseoApi;
}

/** 优先使用本机凭据，允许测试脚本为本机 daemon 提供备用密码。 */
export async function connectLocalClient(
  clientId: string,
  url = "ws://127.0.0.1:6767/ws",
  password?: string,
): Promise<LocalClient> {
  const path = join(homedir(), ".paseo", "local-credential");
  const usePassword = password && !existsSync(path);
  const daemon = new DaemonClient({
    url,
    clientId,
    clientType: "cli",
    ...(usePassword ? { password } : { localCredential: () => readFileSync(path, "utf8").trim() }),
    reconnect: { enabled: false },
  });
  await daemon.connect();
  return { daemon, client: createPaseoApi(daemon) };
}

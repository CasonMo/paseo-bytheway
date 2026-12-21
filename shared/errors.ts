export type BythewayErrorCode =
  | "thread-stopped"
  | "thread-not-found"
  | "main-agent-missing"
  | "main-workspace-missing"
  | "profile-unavailable"
  | "provider-locked"
  | "concurrency-limit"
  | "thread-running"
  | "cancel-helper-failed"
  | "not-running"
  | "control-switch-failed"
  | "provider-mode-missing";

const PREFIX = "[[bytheway:";
const SUFFIX = "]]";

export function bythewayError(code: BythewayErrorCode, fallback: string): Error {
  return new Error(`${PREFIX}${code}${SUFFIX} ${fallback}`);
}

export function parseBythewayError(
  message: string,
): { code: BythewayErrorCode; fallback: string } | null {
  // Paseo may wrap plugin RPC failures in a transport prefix and diagnostic suffix.
  message = message
    .replace(/^Request failed:\s*/, "")
    .replace(/\s+requestType=plugin\.rpc\.invoke\.request(?:\s+code=\S+)?$/, "");
  if (!message.startsWith(PREFIX)) return null;
  const end = message.indexOf(SUFFIX);
  if (end < PREFIX.length) return null;
  const code = message.slice(PREFIX.length, end) as BythewayErrorCode;
  return { code, fallback: message.slice(end + SUFFIX.length).trim() };
}

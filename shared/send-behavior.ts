/** 侧聊运行中发送消息的实际行为（对应 daemon 的 activeTurnBehavior）。 */
export type AppliedBehavior = "send" | "queue" | "interrupt";
export type BusySendBehavior = "queue" | "interrupt";

/**
 * 解析实际发送行为：
 * - 空闲 → 普通发送
 * - 运行中 → 按设置排队，或打断当前回答后发送。
 */
export function resolveSendBehavior(busy: boolean, choice: BusySendBehavior): AppliedBehavior {
  if (!busy) return "send";
  return choice === "queue" ? "queue" : "interrupt";
}

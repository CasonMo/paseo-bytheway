import { test } from "vitest";
import { resolveSendBehavior } from "./send-behavior";

test("空闲时普通发送", () => {
  if (resolveSendBehavior(false, "queue") !== "send") throw new Error("idle should send");
});

test("运行中按设置排队", () => {
  if (resolveSendBehavior(true, "queue") !== "queue") throw new Error("busy should queue");
});

test("运行中按设置打断", () => {
  if (resolveSendBehavior(true, "interrupt") !== "interrupt") {
    throw new Error("busy should interrupt");
  }
});

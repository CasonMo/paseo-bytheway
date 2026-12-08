import { describe, expect, it } from "vitest";
import { notificationContent, shouldNotifyPermission } from "./notification-policy";

const base = {
  notifyOnPermission: true,
  permissionPolicy: "follow" as const,
};

describe("shouldNotifyPermission", () => {
  it("notifies for follow/ask requests", () => {
    expect(shouldNotifyPermission(base, "read")).toBe(true);
    expect(shouldNotifyPermission({ ...base, permissionPolicy: "ask" }, "write")).toBe(true);
  });

  it("skips notifications when disabled or auto-handled", () => {
    expect(shouldNotifyPermission({ ...base, notifyOnPermission: false }, "read")).toBe(false);
    expect(shouldNotifyPermission({ ...base, permissionPolicy: "deny-all" }, "write")).toBe(false);
    expect(
      shouldNotifyPermission({ ...base, permissionPolicy: "allow-readonly" }, "read"),
    ).toBe(false);
    expect(
      shouldNotifyPermission({ ...base, permissionPolicy: "allow-readonly" }, "write"),
    ).toBe(true);
  });
});

describe("notificationContent", () => {
  it("uses language-neutral status icons", () => {
    expect(notificationContent("finished", "Thread A")).toEqual({
      title: "ByTheWay · ✅",
      body: "Thread A",
    });
    expect(notificationContent("failed", "Thread B").title).toBe("ByTheWay · ❌");
    expect(notificationContent("permission", "Thread C").title).toBe("ByTheWay · ⚠️");
  });
});

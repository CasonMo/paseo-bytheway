import { describe, expect, it } from "vitest";
import { localizeServerMessage } from "./i18n";
import { resources } from "./messages";

function keyPaths(value: unknown, prefix = ""): string[] {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
      keyPaths(child, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [prefix];
}

describe("locale resources", () => {
  it.each(Object.entries(resources))("%s has all English keys and placeholders", (locale, resource) => {
    const paths = keyPaths(resources.en);
    expect(keyPaths(resource).sort()).toEqual([...paths].sort());
    function placeholders(catalog: typeof resources.en, path: string) {
      const text = path.split(".").reduce<unknown>(
        (node, key) => (node as Record<string, unknown>)[key], catalog,
      );
      return String(text).match(/{{[^}]+}}/g)?.sort() ?? [];
    }
    for (const path of paths) {
      expect(placeholders(resource, path), locale + "." + path).toEqual(placeholders(resources.en, path));
    }
  });

  it("every locale value is a non-empty string", () => {
    for (const resource of Object.values(resources)) {
      for (const path of keyPaths(resource)) {
        const value = path
          .split(".")
          .reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], resource);
        expect(typeof value, path).toBe("string");
        expect((value as string).trim().length, path).toBeGreaterThan(0);
      }
    }
  });
});

describe("localizeServerMessage", () => {
  it("translates runtime control failures into actionable English", () => {
    expect(localizeServerMessage("运行配置切换失败：未知原因", "en")).toContain("Agent settings switch failed");
    expect(localizeServerMessage("思考档切换未生效（当前仍是 low）", "en")).toContain("Thinking level switch failed");
    expect(localizeServerMessage("功能项 plan_mode 切换未生效", "en")).toContain("Feature switch failed");
    expect(localizeServerMessage("模式切换未生效（当前仍是 auto）", "en")).toContain("Mode switch failed");
  });

  it.each(["ja", "ko"] as const)("handles %s error codes and legacy status text", (lang) => {
    const catalog = resources[lang];
    const locale = lang === "ja" ? "ja-JP" : "ko-KR";
    expect(localizeServerMessage("[[bytheway:profile-unavailable]] 选择配置", locale))
      .toBe(catalog.errors["profile-unavailable"]);
    expect(localizeServerMessage("功能项切换未生效", lang)).toBe(catalog.errors.featureSwitch);
    expect(localizeServerMessage("已停止", locale)).toBe(catalog.statusStopped);
    expect(localizeServerMessage("External error", locale)).toBe("External error");
  });

  it("removes the daemon wrapper around plugin errors", () => {
    const wrapped = "Request failed: [[bytheway:main-agent-missing]] 主会话不可用 requestType=plugin.rpc.invoke.request code=handler_error";
    expect(localizeServerMessage(wrapped, "zh-CN")).toBe("主会话不可用");
    expect(localizeServerMessage(wrapped, "en")).toBe(resources.en.errors["main-agent-missing"]);
  });

  it("leaves Chinese messages unchanged", () => {
    const message = "运行配置切换失败：未知原因";
    expect(localizeServerMessage(message, "zh-CN")).toBe(message);
  });

  it("localizes stable server error codes and strips the prefix for Chinese", () => {
    const coded = "[[bytheway:thread-running]] 该侧聊仍在运行，请先停止再重建";
    expect(localizeServerMessage(coded, "en")).toContain("still running");
    expect(localizeServerMessage(coded, "zh-CN")).toBe("该侧聊仍在运行，请先停止再重建");
  });
});

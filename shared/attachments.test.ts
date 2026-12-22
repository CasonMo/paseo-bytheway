import { describe, expect, it } from "vitest";
import {
  attachmentFallbackText,
  MAX_ATTACHMENT_BASE64_CHARS,
  MAX_ATTACHMENT_COUNT,
  MAX_TOTAL_BASE64_CHARS,
  splitImages,
  type UserAttachment,
} from "./attachments";
import { threadsAsk, userAttachmentSchema, userAttachmentsSchema } from "./contracts";

function attachment(overrides: Partial<UserAttachment> = {}): UserAttachment {
  return {
    kind: "file",
    fileName: "notes.txt",
    mimeType: "text/plain",
    data: "aGVsbG8=",
    ...overrides,
  };
}

describe("userAttachmentSchema", () => {
  it("accepts image and file attachments", () => {
    expect(userAttachmentSchema.safeParse(attachment()).success).toBe(true);
    expect(
      userAttachmentSchema.safeParse(
        attachment({ kind: "image", fileName: "shot.png", mimeType: "image/png" }),
      ).success,
    ).toBe(true);
  });

  it("rejects image kind with non-image mimeType", () => {
    expect(
      userAttachmentSchema.safeParse(attachment({ kind: "image", mimeType: "text/plain" })).success,
    ).toBe(false);
  });

  it("rejects oversized base64 payload", () => {
    expect(
      userAttachmentSchema.safeParse(
        attachment({ data: "a".repeat(MAX_ATTACHMENT_BASE64_CHARS + 1) }),
      ).success,
    ).toBe(false);
  });
});

describe("userAttachmentsSchema", () => {
  it("rejects more than the count limit", () => {
    const list = Array.from({ length: MAX_ATTACHMENT_COUNT + 1 }, () => attachment());
    expect(userAttachmentsSchema.safeParse(list).success).toBe(false);
  });

  it("rejects payloads over the total size limit", () => {
    const half = "a".repeat(Math.ceil(MAX_TOTAL_BASE64_CHARS / 2));
    const list = [attachment({ data: half }), attachment({ data: half }), attachment()];
    expect(userAttachmentsSchema.safeParse(list).success).toBe(false);
  });
});

describe("threadsAsk input", () => {
  const base = { mainAgentId: "agent_1" };

  it("requires question or attachments", () => {
    expect(threadsAsk.input.safeParse({ ...base, question: "" }).success).toBe(false);
    expect(threadsAsk.input.safeParse({ ...base, question: "hi" }).success).toBe(true);
    expect(
      threadsAsk.input.safeParse({ ...base, question: "", attachments: [attachment()] }).success,
    ).toBe(true);
  });

  it("accepts a bounded optional prompt locale", () => {
    expect(
      threadsAsk.input.safeParse({ ...base, question: "hi", locale: "zh-CN" }).success,
    ).toBe(true);
    expect(
      threadsAsk.input.safeParse({ ...base, question: "hi", locale: "x".repeat(36) }).success,
    ).toBe(false);
  });

  it("rejects non-scalar or oversized feature values", () => {
    expect(
      threadsAsk.input.safeParse({
        ...base,
        question: "hi",
        featureValues: { nested: { value: true } },
      }).success,
    ).toBe(false);
    const tooMany = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`feature_${index}`, true]),
    );
    expect(
      threadsAsk.input.safeParse({ ...base, question: "hi", featureValues: tooMany }).success,
    ).toBe(false);
  });
});

describe("splitImages", () => {
  it("keeps images and drops files", () => {
    const image = attachment({ kind: "image", fileName: "shot.png", mimeType: "image/png" });
    const file = attachment();
    expect(splitImages([image, file])).toEqual([{ data: image.data, mimeType: "image/png" }]);
  });

  it("handles empty input", () => {
    expect(splitImages([])).toEqual([]);
  });
});

describe("attachmentFallbackText", () => {
  it("lists attachment names", () => {
    expect(attachmentFallbackText([attachment(), attachment({ fileName: "spec.pdf" })])).toBe(
      "[attachments] notes.txt, spec.pdf",
    );
  });
});

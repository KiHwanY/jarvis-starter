import { describe, expect, it } from "vitest";
import { getCurrentTimeTool } from "./get-current-time";
import type { ToolContext } from "./types";

const ctx = (now: string): ToolContext => ({
  userId: "u",
  conversationId: "c",
  turnId: "t",
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => new Date(now),
  signal: new AbortController().signal,
});

describe("get_current_time", () => {
  it("returns KST time from the injected clock (UTC 15:30 → next day 00:30)", async () => {
    const result = await getCurrentTimeTool.run(
      {},
      ctx("2026-12-21T15:30:00Z"),
    );
    expect(result).toEqual({
      kind: "ok",
      modelContent: JSON.stringify({
        iso: "2026-12-22T00:30:00+09:00",
        timeZone: "Asia/Seoul",
        display: "2026년 12월 22일 (화) 오전 12:30",
      }),
      summary: "현재 시간 · 2026년 12월 22일 (화) 오전 12:30",
    });
  });

  it("rejects unexpected input fields", async () => {
    await expect(
      getCurrentTimeTool.run({ tz: "UTC" }, ctx("2026-12-21T00:00:00Z")),
    ).resolves.toMatchObject({ kind: "invalid_input" });
  });

  it("is safe without confirmation and has an empty object schema", () => {
    expect(getCurrentTimeTool.requiresConfirmation).toBe(false);
    expect(getCurrentTimeTool.spec.inputSchema).toMatchObject({
      type: "object",
      properties: {},
    });
  });
});

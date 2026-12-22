import { describe, expect, it, vi } from "vitest";
import { createRegistry } from "./define-tool";
import { createDeleteMemoTool, type DeleteMemoDeps } from "./delete-memo";
import { runTool } from "./run-tool";
import type { ToolContext } from "./types";

const ID = "22222222-2222-4222-8222-222222222222";
const ctx: ToolContext = {
  userId: "user-1",
  conversationId: "conv-1",
  turnId: "turn-1",
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => new Date(0),
  signal: new AbortController().signal,
};
const memo = {
  id: ID,
  content: "우유 사기",
  createdAt: new Date("2026-12-22T05:03:00Z"),
  fingerprint: "f1",
};

function setup(found: typeof memo | null = memo) {
  const findMemo = vi.fn<DeleteMemoDeps["findMemo"]>(async () => found);
  const tool = createDeleteMemoTool({ findMemo });
  const call = (input: unknown) =>
    runTool(createRegistry([tool]), { id: "c", name: tool.name, input }, ctx);
  return { findMemo, tool, call };
}

describe("delete_memo", () => {
  it("only prepares a confirmation card from the stored memo", async () => {
    const { findMemo, call } = setup();
    const result = await call({ memoId: ID });
    expect(findMemo).toHaveBeenCalledWith("user-1", ID);
    expect(result).toMatchObject({
      status: "confirm_requested",
      summary: "메모 삭제 · 우유 사기",
      draft: {
        kind: "delete_memo",
        targetId: ID,
        fingerprint: "f1",
        detail: "우유 사기",
        caption: "2026년 12월 22일 (화) 오후 2:03 저장",
      },
    });
    expect(result.modelContent).toContain("awaiting_user_confirmation");
    expect(result.modelContent).not.toContain("우유");
  });

  it("run is always blocked", async () => {
    const { tool, findMemo } = setup();
    expect(tool.requiresConfirmation).toBe(true);
    expect(await tool.run({ memoId: ID }, ctx)).toEqual({ kind: "blocked" });
    expect(findMemo).not.toHaveBeenCalled();
  });

  it("reports a made-up or foreign id as target_not_found", async () => {
    const result = await setup(null).call({ memoId: ID });
    expect(result).toMatchObject({
      status: "error",
      errorCode: "target_not_found",
    });
    expect(result.draft).toBeUndefined();
  });

  it.each([[{ memoId: "1" }], [{ memoId: ID, confirmed: true }], [{}]])(
    "rejects %j",
    async (input) => {
      const { call, findMemo } = setup();
      expect((await call(input)).errorCode).toBe("invalid_input");
      expect(findMemo).not.toHaveBeenCalled();
    },
  );
});

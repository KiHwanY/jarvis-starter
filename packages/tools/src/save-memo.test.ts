import { describe, expect, it, vi } from "vitest";
import { createSaveMemoTool, type SaveMemoDeps } from "./save-memo";
import type { ToolContext } from "./types";

const ctx = (turnId = "turn-1"): ToolContext => ({
  userId: "user-1",
  conversationId: "conv-1",
  turnId,
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => new Date(0),
  signal: new AbortController().signal,
});

function deps() {
  let n = 0;
  const insertMemo = vi.fn<SaveMemoDeps["insertMemo"]>(async () => {
    n += 1;
    return { id: `memo-${n}`, createdAt: new Date("2026-12-21T05:03:00Z") };
  });
  return { insertMemo };
}

describe("save_memo", () => {
  it("trims content, inserts with user/conversation ids and returns KST createdAt", async () => {
    const d = deps();
    const tool = createSaveMemoTool(d);
    const result = await tool.run({ content: "  우유 사기  " }, ctx());
    expect(d.insertMemo).toHaveBeenCalledWith({
      userId: "user-1",
      conversationId: "conv-1",
      content: "우유 사기",
    });
    expect(result).toEqual({
      kind: "ok",
      modelContent: JSON.stringify({
        saved: true,
        id: "memo-1",
        createdAt: "2026-12-21T14:03:00+09:00",
      }),
      summary: "메모 저장 · 우유 사기",
    });
  });

  it.each([
    ["whitespace only", "   "],
    ["1001 chars", "가".repeat(1001)],
  ])("rejects %s without inserting", async (_label, content) => {
    const d = deps();
    const result = await createSaveMemoTool(d).run({ content }, ctx());
    expect(result).toMatchObject({ kind: "invalid_input", paths: ["content"] });
    expect(d.insertMemo).not.toHaveBeenCalled();
  });

  it("accepts exactly 1000 chars and shortens the summary", async () => {
    const d = deps();
    const result = await createSaveMemoTool(d).run(
      { content: "가".repeat(1000) },
      ctx(),
    );
    expect(result).toMatchObject({
      kind: "ok",
      summary: `메모 저장 · ${"가".repeat(40)}…`,
    });
  });

  it("runs the same content only once per turn, but again in a new turn", async () => {
    const d = deps();
    const tool = createSaveMemoTool(d);
    const first = await tool.run({ content: "우유" }, ctx("turn-1"));
    const second = await tool.run({ content: " 우유 " }, ctx("turn-1"));
    expect(second).toEqual(first);
    expect(d.insertMemo).toHaveBeenCalledTimes(1);
    await tool.run({ content: "우유" }, ctx("turn-2"));
    expect(d.insertMemo).toHaveBeenCalledTimes(2);
  });

  it("does not remember a failed insert, so a retry in the same turn runs again", async () => {
    const d = deps();
    d.insertMemo.mockRejectedValueOnce(new Error("db down"));
    const tool = createSaveMemoTool(d);
    await expect(tool.run({ content: "우유" }, ctx())).rejects.toThrow();
    await expect(tool.run({ content: "우유" }, ctx())).resolves.toMatchObject({
      kind: "ok",
    });
    expect(d.insertMemo).toHaveBeenCalledTimes(2);
  });

  it("is not a confirmation-required tool", () => {
    expect(createSaveMemoTool(deps()).requiresConfirmation).toBe(false);
  });
});

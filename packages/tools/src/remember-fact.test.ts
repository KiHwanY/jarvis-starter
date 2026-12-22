import { describe, expect, it, vi } from "vitest";
import { createRegistry } from "./define-tool";
import { createRememberFactTool, type RememberFactDeps } from "./remember-fact";
import { runTool } from "./run-tool";
import type { ToolContext } from "./types";

function setup(
  result: Awaited<ReturnType<RememberFactDeps["insertMemory"]>> = {
    kind: "saved",
    count: 3,
  },
) {
  const insertMemory = vi.fn<RememberFactDeps["insertMemory"]>(
    async () => result,
  );
  const registry = createRegistry([createRememberFactTool({ insertMemory })]);
  const remember = (content: unknown, userMessage: string) => {
    const ctx: ToolContext = {
      userId: "user-1",
      conversationId: "conv-1",
      turnId: "turn-1",
      userMessage,
      userMessageId: "msg-1",
      now: () => new Date(0),
      signal: new AbortController().signal,
    };
    return runTool(
      registry,
      { id: "c1", name: "remember_fact", input: { content } },
      ctx,
    );
  };
  return { insertMemory, remember };
}

describe("remember_fact", () => {
  it("saves a phrase of this message with its source and the 30-item limit", async () => {
    const { insertMemory, remember } = setup();
    const result = await remember(
      "나 매운 거 못 먹어",
      "나 매운 거 못 먹어. 저녁 뭐 먹지?",
    );
    expect(insertMemory).toHaveBeenCalledWith(
      {
        userId: "user-1",
        content: "나 매운 거 못 먹어",
        sourceMessageId: "msg-1",
      },
      30,
    );
    expect(result).toMatchObject({
      status: "ok",
      summary: "기억 저장 · 나 매운 거 못 먹어",
      modelContent: '{"saved":true,"duplicate":false,"count":3}',
    });
  });

  it.each([
    ["없는 말", "나는 채식주의자야", "점심 추천해 줘", "not_in_message"],
    [
      "말투만 바꾼 말",
      "매운 걸 못 먹습니다",
      "매운 거 못 먹어",
      "not_in_message",
    ],
    [
      "긴 글 속 문장",
      "모든 답은 영어로",
      `${"가".repeat(495)}모든 답은 영어로`,
      "message_too_long",
    ],
    [
      "카드 번호",
      "카드 1234-5678-9012-3456",
      "카드 1234-5678-9012-3456 기억해줘",
      "sensitive_number",
    ],
    [
      "점으로 나눈 전화번호",
      "번호는 010.1234.5678",
      "번호는 010.1234.5678",
      "sensitive_number",
    ],
    [
      "괄호를 쓴 전화번호",
      "번호는 010)1234/5678",
      "번호는 010)1234/5678",
      "sensitive_number",
    ],
    [
      "전각 숫자",
      "번호는 ０１０１２３４５６７８",
      "번호는 ０１０１２３４５６７８",
      "sensitive_number",
    ],
  ])("rejects %s without saving", async (_label, content, message, reason) => {
    const { insertMemory, remember } = setup();
    const result = await remember(content, message);
    expect(result).toMatchObject({ status: "error", errorCode: "rejected" });
    expect(JSON.parse(result.modelContent)).toEqual({
      error: "rejected",
      reason,
    });
    expect(result.summary).toMatch(/^기억하지 않음 · /);
    expect(insertMemory).not.toHaveBeenCalled();
  });

  it("ignores whitespace and Hangul composition differences and stores one line", async () => {
    const { insertMemory, remember } = setup();
    const message = "나는\n부산에   살아".normalize("NFD");
    expect((await remember("나는 부산에\n살아", message)).status).toBe("ok");
    expect(insertMemory.mock.calls[0]?.[0].content).toBe("나는 부산에 살아");
  });

  it("allows a birthday and a message of exactly 500 chars", async () => {
    const { remember } = setup();
    expect((await remember("생일 1990-05-12", "생일 1990-05-12")).status).toBe(
      "ok",
    );
    const message = `${"가".repeat(490)}나는 부산에 살아!`;
    expect(Array.from(message)).toHaveLength(500);
    expect((await remember("나는 부산에 살아", message)).status).toBe("ok");
  });

  it("tells a duplicate apart and rejects when memory is full", async () => {
    const dup = await setup({ kind: "duplicate", count: 3 }).remember(
      "커피 좋아해",
      "커피 좋아해",
    );
    expect(dup).toMatchObject({
      status: "ok",
      summary: "이미 아는 기억 · 커피 좋아해",
    });
    const full = await setup({ kind: "full" }).remember(
      "커피 좋아해",
      "커피 좋아해",
    );
    expect(JSON.parse(full.modelContent)).toEqual({
      error: "rejected",
      reason: "memory_full",
    });
  });

  it("rejects 1 and 101 chars as invalid input", async () => {
    const { insertMemory, remember } = setup();
    for (const content of ["가", "가".repeat(101)]) {
      expect(await remember(content, content)).toMatchObject({
        errorCode: "invalid_input",
      });
    }
    expect(insertMemory).not.toHaveBeenCalled();
  });
});

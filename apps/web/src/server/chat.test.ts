import {
  type ChatMessage,
  createFakeProvider,
  LlmError,
  type LlmProvider,
} from "@jarvis/llm";
import { createRegistry, createSaveMemoTool } from "@jarvis/tools";
import { describe, expect, it, vi } from "vitest";
import type { ChatStreamEvent } from "../lib/chat-types";
import { type ChatDeps, type ChatResult, runChat } from "./chat";

const CONV_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<ChatDeps> = {}) {
  const stored: ChatMessage[] = [];
  const deps: ChatDeps = {
    userId: "user-1",
    limits: { requests: 10, tokens: 1000 },
    getProvider: () => createFakeProvider({ delayMs: 0 }),
    getTools: () => createRegistry([]),
    newTurnId: () => "turn-1",
    getConversation: vi.fn(async () => ({ id: CONV_ID })),
    createConversation: vi.fn(async () => ({ id: CONV_ID })),
    listMessages: vi.fn(async () => [...stored]),
    addMessage: vi.fn(async (m) => {
      stored.push({ role: m.role, content: m.content });
      return { id: `m${stored.length}` };
    }),
    saveAssistantTurn: vi.fn(async (t) => {
      stored.push({ role: "assistant", content: t.content });
      return { id: `m${stored.length}` };
    }),
    reserveRequest: vi.fn(async () => ({ ok: true as const })),
    addTokens: vi.fn(async () => {}),
    now: () => new Date("2026-12-17T14:59:59Z"),
    log: vi.fn(),
    ...overrides,
  };
  return { deps, stored };
}

async function events(result: ChatResult): Promise<ChatStreamEvent[]> {
  if (result.type !== "stream")
    throw new Error(`expected stream, got ${result.status}`);
  const out: ChatStreamEvent[] = [];
  for await (const e of result.events) out.push(e);
  return out;
}

const signal = () => new AbortController().signal;

describe("runChat", () => {
  it("creates a conversation and streams meta → delta* → done, saving assistant once", async () => {
    const { deps } = makeDeps();
    const result = await runChat({ message: "안녕" }, signal(), deps);
    const evs = await events(result);

    expect(evs[0]).toEqual({ type: "meta", conversationId: CONV_ID });
    expect(evs.filter((e) => e.type === "delta").length).toBeGreaterThanOrEqual(
      2,
    );
    expect(evs.at(-1)).toEqual({ type: "done" });
    const text = evs
      .flatMap((e) => (e.type === "delta" ? [e.text] : []))
      .join("");
    expect(text).toBe("가짜 응답(맥락 1개): 안녕");

    expect(deps.createConversation).toHaveBeenCalledWith("user-1", "안녕");
    const saved = vi.mocked(deps.addMessage).mock.calls.map(([m]) => m);
    expect(saved).toEqual([
      { conversationId: CONV_ID, role: "user", content: "안녕" },
    ]);
    expect(deps.saveAssistantTurn).toHaveBeenCalledTimes(1);
    expect(deps.saveAssistantTurn).toHaveBeenCalledWith({
      conversationId: CONV_ID,
      content: text,
      inputTokens: 10,
      outputTokens: 10,
      model: "fake",
      toolCalls: [],
    });
    // 예약 시각을 그대로 넘겨 같은 KST 날짜에 합산한다
    expect(deps.addTokens).toHaveBeenCalledWith(
      "user-1",
      20,
      new Date("2026-12-17T14:59:59Z"),
    );
  });

  it("returns 404 for an unknown conversation without reserving or saving", async () => {
    const { deps } = makeDeps({ getConversation: vi.fn(async () => null) });
    const result = await runChat(
      { conversationId: CONV_ID, message: "x" },
      signal(),
      deps,
    );
    expect(result).toEqual({
      type: "json",
      status: 404,
      body: { error: "not_found" },
    });
    expect(deps.reserveRequest).not.toHaveBeenCalled();
    expect(deps.addMessage).not.toHaveBeenCalled();
  });

  it("returns 429 when the daily limit is hit, without calling the provider or saving anything", async () => {
    const provider: LlmProvider = { name: "spy", streamChat: vi.fn() };
    const { deps } = makeDeps({
      reserveRequest: vi.fn(async () => ({
        ok: false as const,
        reason: "requests" as const,
      })),
      getProvider: () => provider,
    });
    const result = await runChat({ message: "x" }, signal(), deps);
    expect(result).toMatchObject({
      type: "json",
      status: 429,
      body: { error: "daily_limit_exceeded" },
    });
    expect(provider.streamChat).not.toHaveBeenCalled();
    expect(deps.createConversation).not.toHaveBeenCalled();
    expect(deps.addMessage).not.toHaveBeenCalled();
  });

  it("continues an existing conversation with its history as context", async () => {
    const { deps, stored } = makeDeps();
    stored.push(
      { role: "user", content: "안녕" },
      { role: "assistant", content: "네" },
    );
    const evs = await events(
      await runChat(
        { conversationId: CONV_ID, message: "두번째" },
        signal(),
        deps,
      ),
    );
    const text = evs
      .flatMap((e) => (e.type === "delta" ? [e.text] : []))
      .join("");
    expect(text).toContain("맥락 3개");
    expect(deps.createConversation).not.toHaveBeenCalled();
  });

  it("emits a timeout error event and does not save the assistant reply", async () => {
    const hanging: LlmProvider = {
      name: "hang",
      async *streamChat() {
        yield { type: "delta", text: "부분" };
        await new Promise(() => {});
      },
    };
    const { deps } = makeDeps({
      getProvider: () => hanging,
      timeouts: { firstTokenMs: 1000, totalMs: 30 },
    });
    const evs = await events(await runChat({ message: "x" }, signal(), deps));
    expect(evs.at(-1)).toMatchObject({ type: "error", code: "timeout" });
    const roles = vi.mocked(deps.addMessage).mock.calls.map(([m]) => m.role);
    expect(roles).toEqual(["user"]);
    expect(deps.saveAssistantTurn).not.toHaveBeenCalled();
    expect(deps.addTokens).not.toHaveBeenCalled();
  });

  it("maps provider failures to a fixed upstream message that never contains the raw error", async () => {
    const broken: LlmProvider = {
      name: "broken",
      // biome-ignore lint/correctness/useYield: 바로 실패하는 provider
      async *streamChat() {
        throw new Error("401 invalid x-api-key sk-ant-qa-marker-123");
      },
    };
    const { deps } = makeDeps({ getProvider: () => broken });
    const evs = await events(await runChat({ message: "x" }, signal(), deps));
    expect(evs.at(-1)).toMatchObject({ type: "error", code: "upstream" });
    expect(JSON.stringify(evs)).not.toContain("sk-ant");
    expect(JSON.stringify(vi.mocked(deps.log).mock.calls)).not.toContain(
      "sk-ant",
    );
  });

  it("passes rate_limited through as an error event", async () => {
    const limited: LlmProvider = {
      name: "limited",
      // biome-ignore lint/correctness/useYield: 바로 실패하는 provider
      async *streamChat() {
        throw new LlmError("rate_limited");
      },
    };
    const { deps } = makeDeps({ getProvider: () => limited });
    const evs = await events(await runChat({ message: "x" }, signal(), deps));
    expect(evs.at(-1)).toMatchObject({ type: "error", code: "rate_limited" });
  });

  it("aborts the provider mid-stream when the client disconnects, saving no assistant reply", async () => {
    const seen: { signal?: AbortSignal } = {};
    const inner = createFakeProvider({ delayMs: 20, chunkSize: 1 });
    const provider: LlmProvider = {
      name: "capturing",
      streamChat(messages, opts) {
        seen.signal = opts.signal;
        return inner.streamChat(messages, opts);
      },
    };
    const client = new AbortController();
    const { deps } = makeDeps({ getProvider: () => provider });
    const result = await runChat({ message: "긴 질문" }, client.signal, deps);
    if (result.type !== "stream") throw new Error("expected stream");

    const types: string[] = [];
    for await (const event of result.events) {
      types.push(event.type);
      if (event.type === "delta") client.abort(); // 첫 delta 뒤 연결 끊김
    }
    expect(types).toEqual(["meta", "delta"]);
    expect(seen.signal?.aborted).toBe(true);
    expect(vi.mocked(deps.addMessage).mock.calls.map(([m]) => m.role)).toEqual([
      "user",
    ]);
    expect(deps.saveAssistantTurn).not.toHaveBeenCalled();
    expect(deps.addTokens).not.toHaveBeenCalled();
  });

  it("AC1/AC5 (unit): '우유 사기 메모해줘' saves a memo, streams tool events and saves the turn with its tool call", async () => {
    const insertMemo = vi.fn(async () => ({
      id: "memo-1",
      createdAt: new Date("2026-12-17T14:59:59Z"),
    }));
    const { deps } = makeDeps({
      getTools: () => createRegistry([createSaveMemoTool({ insertMemo })]),
    });
    const evs = await events(
      await runChat({ message: "우유 사기 메모해줘" }, signal(), deps),
    );
    expect(
      evs.map((e) => (e.type === "tool" ? `tool:${e.status}` : e.type)),
    ).toEqual(
      expect.arrayContaining([
        "meta",
        "tool:running",
        "tool:ok",
        "delta",
        "done",
      ]),
    );
    expect(evs[0]?.type).toBe("meta");
    expect(evs[1]).toMatchObject({
      type: "tool",
      status: "running",
      name: "save_memo",
    });
    expect(evs[2]).toMatchObject({
      type: "tool",
      status: "ok",
      name: "save_memo",
    });
    expect(evs.at(-1)).toEqual({ type: "done" });
    expect(insertMemo).toHaveBeenCalledWith({
      userId: "user-1",
      conversationId: CONV_ID,
      content: "우유 사기",
    });
    expect(deps.reserveRequest).toHaveBeenCalledTimes(2);
    expect(
      vi.mocked(deps.addTokens).mock.calls.reduce((sum, [, n]) => sum + n, 0),
    ).toBe(40);
    expect(deps.saveAssistantTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        inputTokens: 20,
        outputTokens: 20,
        toolCalls: [
          expect.objectContaining({
            seq: 0,
            name: "save_memo",
            status: "ok",
            summary: "메모 저장 · 우유 사기",
          }),
        ],
      }),
    );
  });

  it("a message without tool keywords behaves like stage 1 even with tools registered", async () => {
    const { deps } = makeDeps({
      getTools: () =>
        createRegistry([createSaveMemoTool({ insertMemo: vi.fn() })]),
    });
    const evs = await events(
      await runChat({ message: "안녕" }, signal(), deps),
    );
    expect(evs.some((e) => e.type === "tool")).toBe(false);
    expect(
      evs.flatMap((e) => (e.type === "delta" ? [e.text] : [])).join(""),
    ).toBe("가짜 응답(맥락 1개): 안녕");
    expect(deps.reserveRequest).toHaveBeenCalledTimes(1);
  });

  it("AC5 (unit): a failed second reserve → error(daily_limit) and saveAssistantTurn is never called", async () => {
    const reserveRequest = vi
      .fn<ChatDeps["reserveRequest"]>()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValue({ ok: false, reason: "requests" });
    const { deps } = makeDeps({
      reserveRequest,
      getTools: () =>
        createRegistry([
          createSaveMemoTool({
            insertMemo: vi.fn(async () => ({
              id: "m",
              createdAt: new Date(0),
            })),
          }),
        ]),
    });
    const evs = await events(
      await runChat({ message: "우유 메모해줘" }, signal(), deps),
    );
    expect(evs.at(-1)).toMatchObject({ type: "error", code: "daily_limit" });
    expect(reserveRequest).toHaveBeenCalledTimes(2);
    expect(deps.saveAssistantTurn).not.toHaveBeenCalled();
  });
});

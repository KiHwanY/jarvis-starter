import {
  createFakeProvider,
  type FakeTurn,
  type LlmMessage,
  type LlmProvider,
  type StreamChatOptions,
} from "@jarvis/llm";
import {
  createDeleteMemoTool,
  createRegistry,
  createSaveMemoTool,
  defineTool,
  getCurrentTimeTool,
  type RegisteredTool,
} from "@jarvis/tools";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ChatStreamEvent } from "../lib/chat-types";
import {
  type AgentLoopDeps,
  type AgentLoopResult,
  CONFIRM_REPLY_TEXT,
  EMPTY_REPLY_TEXT,
  MAX_LLM_CALLS,
  runAgentLoop,
} from "./agent-loop";

const RESERVED_AT = new Date("2026-12-21T05:00:00Z");
const NOW = new Date("2026-12-21T05:00:01Z");

interface SeenCall {
  messages: LlmMessage[];
  opts: StreamChatOptions;
}

/** fake provider 를 감싸 호출마다 받은 messages(복사본)·옵션을 기록한다. */
function spyProvider(script: FakeTurn[]) {
  const inner = createFakeProvider({ delayMs: 0, script });
  const calls: SeenCall[] = [];
  const provider: LlmProvider = {
    name: "spy",
    streamChat(messages, opts) {
      calls.push({ messages: [...messages], opts });
      return inner.streamChat(messages, opts);
    },
  };
  return { provider, calls };
}

function memoTool() {
  const insertMemo = vi.fn(async () => ({
    id: "memo-1",
    createdAt: new Date("2026-12-21T05:00:00Z"),
  }));
  return { tool: createSaveMemoTool({ insertMemo }), insertMemo };
}

function makeDeps(
  provider: LlmProvider,
  tools: RegisteredTool[],
  overrides: Partial<AgentLoopDeps> = {},
): AgentLoopDeps {
  return {
    provider,
    registry: createRegistry(tools),
    system: "sys",
    userId: "user-1",
    conversationId: "conv-1",
    turnId: "turn-1",
    userMessage: "질문",
    userMessageId: "msg-1",
    limits: { requests: 10, tokens: 1000 },
    firstReservedAt: RESERVED_AT,
    reserveRequest: vi.fn(async () => ({ ok: true as const })),
    addTokens: vi.fn(async () => {}),
    now: () => NOW,
    log: vi.fn(),
    ...overrides,
  };
}

async function drive(
  gen: AsyncGenerator<ChatStreamEvent, AgentLoopResult>,
): Promise<{ events: ChatStreamEvent[]; result: AgentLoopResult }> {
  const events: ChatStreamEvent[] = [];
  let step = await gen.next();
  while (!step.done) {
    events.push(step.value);
    step = await gen.next();
  }
  return { events, result: step.value };
}

const USER: LlmMessage[] = [{ role: "user", content: "질문" }];
const signal = () => new AbortController().signal;
const deltaText = (events: ChatStreamEvent[]) =>
  events.flatMap((e) => (e.type === "delta" ? [e.text] : [])).join("");
const toolEvents = (events: ChatStreamEvent[]) =>
  events.filter((e) => e.type === "tool");

describe("runAgentLoop", () => {
  it("memo turn: 2 provider calls, 1 extra reserve, tokens added per call, tool events running → ok", async () => {
    const { provider, calls } = spyProvider([
      { toolCalls: [{ name: "save_memo", input: { content: "우유 사기" } }] },
      { text: "저장했어요." },
    ]);
    const { tool, insertMemo } = memoTool();
    const deps = makeDeps(provider, [tool]);
    const { events, result } = await drive(runAgentLoop(USER, signal(), deps));

    expect(calls).toHaveLength(2);
    expect(deps.reserveRequest).toHaveBeenCalledTimes(1); // 첫 호출은 runChat 예약
    expect(deps.reserveRequest).toHaveBeenCalledWith(
      "user-1",
      deps.limits,
      NOW,
    );
    expect(vi.mocked(deps.addTokens).mock.calls).toEqual([
      ["user-1", 20, RESERVED_AT],
      ["user-1", 20, NOW],
    ]);
    expect(insertMemo).toHaveBeenCalledWith({
      userId: "user-1",
      conversationId: "conv-1",
      content: "우유 사기",
    });
    expect(toolEvents(events)).toEqual([
      { type: "tool", id: "fake_call_1", name: "save_memo", status: "running" },
      {
        type: "tool",
        id: "fake_call_1",
        name: "save_memo",
        status: "ok",
        summary: "메모 저장 · 우유 사기",
      },
    ]);
    expect(result).toEqual({
      text: "저장했어요.",
      inputTokens: 20,
      outputTokens: 20,
      model: "fake",
      toolCalls: [
        {
          seq: 0,
          name: "save_memo",
          status: "ok",
          input: { content: "우유 사기" },
          summary: "메모 저장 · 우유 사기",
          durationMs: expect.any(Number),
        },
      ],
      actions: [],
    });
    // 두 번째 호출에는 툴 턴과 tool_result 가 붙는다
    const second = calls[1]?.messages ?? [];
    expect(second.at(-2)).toMatchObject({
      role: "assistant",
      toolCalls: [{ id: "fake_call_1", name: "save_memo" }],
    });
    expect(second.at(-1)).toMatchObject({
      role: "tool",
      results: [{ toolCallId: "fake_call_1", isError: false }],
    });
    expect(calls[0]?.opts.tools?.map((t) => t.name)).toEqual(["save_memo"]);
  });

  it("AC4(a): a model that always calls tools stops after 4 calls; the 4th uses toolChoice none", async () => {
    const always: FakeTurn = {
      toolCalls: [{ name: "get_current_time", input: {} }],
    };
    const { provider, calls } = spyProvider([always, always, always, always]);
    const deps = makeDeps(provider, [getCurrentTimeTool]);
    const { events, result } = await drive(runAgentLoop(USER, signal(), deps));

    expect(calls).toHaveLength(MAX_LLM_CALLS);
    expect(calls.map((c) => c.opts.toolChoice)).toEqual([
      "auto",
      "auto",
      "auto",
      "none",
    ]);
    expect(result?.toolCalls).toHaveLength(3); // 4번째 응답의 툴 호출은 실행하지 않는다
    expect(
      toolEvents(events).filter((e) => e.status === "running"),
    ).toHaveLength(3);
    expect(deps.reserveRequest).toHaveBeenCalledTimes(3);
    expect(deps.addTokens).toHaveBeenCalledTimes(4);
  });

  it("AC4(b): a requiresConfirmation tool is blocked, never executed, and the model sees confirmation_required", async () => {
    const execute = vi.fn(async () => "deleted");
    const dangerous = defineTool({
      name: "delete_all",
      description: "위험",
      inputSchema: z.object({}).strict(),
      requiresConfirmation: true,
      untrustedOutput: false,
      timeoutMs: 1000,
      execute,
      toModelContent: (o) => o,
      summarize: () => "삭제",
    });
    const { provider, calls } = spyProvider([
      { toolCalls: [{ name: "delete_all", input: {} }] },
      { text: "할 수 없어요." },
    ]);
    const { events, result } = await drive(
      runAgentLoop(USER, signal(), makeDeps(provider, [dangerous])),
    );
    expect(execute).not.toHaveBeenCalled();
    expect(toolEvents(events).at(-1)).toMatchObject({ status: "blocked" });
    const toolMessage = calls[1]?.messages.at(-1);
    expect(JSON.stringify(toolMessage)).toContain("confirmation_required");
    expect(result?.toolCalls[0]?.status).toBe("blocked");
  });

  it("AC4(c): unknown tool, invalid input and a timed-out tool become errors and the loop still finishes", async () => {
    const slow = defineTool({
      name: "slow",
      description: "느림",
      inputSchema: z.object({}).strict(),
      requiresConfirmation: false,
      untrustedOutput: false,
      timeoutMs: 20,
      execute: () => new Promise<string>(() => {}), // signal 도 무시
      toModelContent: (o) => o,
      summarize: () => "느림",
    });
    const { tool } = memoTool();
    const { provider, calls } = spyProvider([
      {
        toolCalls: [
          { name: "nope", input: {} },
          { name: "save_memo", input: { content: "" } },
          { name: "slow", input: {} },
        ],
      },
      { text: "끝" },
    ]);
    const { events, result } = await drive(
      runAgentLoop(USER, signal(), makeDeps(provider, [tool, slow])),
    );
    expect(
      toolEvents(events)
        .filter((e) => e.status !== "running")
        .map((e) => e.status),
    ).toEqual(["error", "error", "error"]);
    const results = calls[1]?.messages.at(-1);
    expect(JSON.stringify(results)).toContain("unknown_tool");
    expect(JSON.stringify(results)).toContain("invalid_input");
    expect(JSON.stringify(results)).toContain("timeout");
    expect(result?.text).toBe("끝");
  });

  it("AC4(d): with 4 tool calls in one response, 3 run and the 4th gets too_many_calls (all get a tool_result)", async () => {
    const execute = vi.fn(async () => ({ iso: "", timeZone: "", display: "" }));
    const counted = defineTool({
      name: "counted",
      description: "c",
      inputSchema: z.object({}).strict(),
      requiresConfirmation: false,
      untrustedOutput: false,
      timeoutMs: 1000,
      execute,
      toModelContent: () => "ok",
      summarize: () => "c",
    });
    const call = { name: "counted", input: {} };
    const { provider, calls } = spyProvider([
      { toolCalls: [call, call, call, call] },
      { text: "끝" },
    ]);
    const { result } = await drive(
      runAgentLoop(USER, signal(), makeDeps(provider, [counted])),
    );
    expect(execute).toHaveBeenCalledTimes(3);
    const toolMessage = calls[1]?.messages.at(-1);
    expect(toolMessage).toMatchObject({ role: "tool" });
    if (toolMessage?.role !== "tool") throw new Error("expected tool message");
    expect(toolMessage.results).toHaveLength(4);
    expect(toolMessage.results[3]).toMatchObject({
      isError: true,
      content: '{"error":"too_many_calls"}',
    });
    expect(result?.toolCalls.map((t) => t.status)).toEqual([
      "ok",
      "ok",
      "ok",
      "error",
    ]);
  });

  it("AC5: a failed second reserve emits daily_limit and returns null without more provider calls", async () => {
    const { provider, calls } = spyProvider([
      { toolCalls: [{ name: "get_current_time", input: {} }] },
      { text: "x" },
    ]);
    const deps = makeDeps(provider, [getCurrentTimeTool], {
      reserveRequest: vi.fn(async () => ({
        ok: false as const,
        reason: "requests" as const,
      })),
    });
    const { events, result } = await drive(runAgentLoop(USER, signal(), deps));
    expect(calls).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: "error", code: "daily_limit" });
    expect(result).toBeNull();
    expect(deps.addTokens).toHaveBeenCalledTimes(1); // 첫 호출 토큰은 합산됨
  });

  it("stops running tools when the client aborts, emitting no error and returning null", async () => {
    const client = new AbortController();
    const execute = vi.fn(
      (_input: Record<string, never>, ctx: { signal: AbortSignal }) => {
        client.abort();
        return new Promise<string>((_, reject) =>
          ctx.signal.addEventListener("abort", () => reject(new Error("x"))),
        );
      },
    );
    const tool = defineTool({
      name: "t",
      description: "t",
      inputSchema: z.object({}).strict(),
      requiresConfirmation: false,
      untrustedOutput: false,
      timeoutMs: 5000,
      execute,
      toModelContent: (o: string) => o,
      summarize: () => "t",
    });
    const { provider, calls } = spyProvider([
      {
        toolCalls: [
          { name: "t", input: {} },
          { name: "t", input: {} },
        ],
      },
      { text: "x" },
    ]);
    const { events, result } = await drive(
      runAgentLoop(USER, client.signal, makeDeps(provider, [tool])),
    );
    expect(result).toBeNull();
    expect(events.some((e) => e.type === "error")).toBe(false);
    expect(calls).toHaveLength(1);
    expect(execute).toHaveBeenCalledTimes(1); // 두 번째 툴은 이미 abort 된 턴이라 실행 안 함
  });

  it("emits a timeout error when the turn deadline passes", async () => {
    const stuck = defineTool({
      name: "stuck",
      description: "s",
      inputSchema: z.object({}).strict(),
      requiresConfirmation: false,
      untrustedOutput: false,
      timeoutMs: 5000,
      execute: () => new Promise<string>(() => {}),
      toModelContent: (o) => o,
      summarize: () => "s",
    });
    const { provider } = spyProvider([
      { toolCalls: [{ name: "stuck", input: {} }] },
      { text: "x" },
    ]);
    const { events, result } = await drive(
      runAgentLoop(
        USER,
        signal(),
        makeDeps(provider, [stuck], { turnDeadlineMs: 30 }),
      ),
    );
    expect(result).toBeNull();
    expect(events.at(-1)).toMatchObject({ type: "error", code: "timeout" });
  });

  it("separates text from different calls with a blank line, identically in deltas and the saved text", async () => {
    const { provider } = spyProvider([
      {
        text: "확인할게요.",
        toolCalls: [{ name: "get_current_time", input: {} }],
      },
      { text: "지금은 오후예요." },
    ]);
    const { events, result } = await drive(
      runAgentLoop(USER, signal(), makeDeps(provider, [getCurrentTimeTool])),
    );
    expect(deltaText(events)).toBe("확인할게요.\n\n지금은 오후예요.");
    expect(result?.text).toBe(deltaText(events));
  });

  it("does not run the same memo twice in one turn", async () => {
    const { tool, insertMemo } = memoTool();
    const memo = { name: "save_memo", input: { content: "우유" } };
    const { provider } = spyProvider([
      { toolCalls: [memo] },
      { toolCalls: [memo] },
      { text: "끝" },
    ]);
    await drive(runAgentLoop(USER, signal(), makeDeps(provider, [tool])));
    expect(insertMemo).toHaveBeenCalledTimes(1);
  });

  it("never puts raw tool errors into logs or events", async () => {
    const leaky = defineTool({
      name: "leaky",
      description: "l",
      inputSchema: z.object({}).strict(),
      requiresConfirmation: false,
      untrustedOutput: false,
      timeoutMs: 1000,
      execute: async (): Promise<string> => {
        throw new Error("password=hunter2");
      },
      toModelContent: (o) => o,
      summarize: () => "l",
    });
    const { provider } = spyProvider([
      { toolCalls: [{ name: "leaky", input: {} }] },
      { text: "x" },
    ]);
    const deps = makeDeps(provider, [leaky]);
    const { events } = await drive(runAgentLoop(USER, signal(), deps));
    expect(JSON.stringify(events)).not.toContain("hunter2");
    expect(JSON.stringify(vi.mocked(deps.log).mock.calls)).not.toContain(
      "hunter2",
    );
    expect(vi.mocked(deps.log).mock.calls.flat()).toContainEqual(
      expect.stringMatching(/^\[tool\] leaky error tool_failed \d+ms$/),
    );
  });

  it("never saves an empty reply: falls back to tool summaries, or a fixed message without tools", async () => {
    const withTool = spyProvider([
      { toolCalls: [{ name: "get_current_time", input: {} }] },
      { text: "" },
    ]);
    const a = await drive(
      runAgentLoop(
        USER,
        signal(),
        makeDeps(withTool.provider, [getCurrentTimeTool]),
      ),
    );
    expect(a.result?.text).toMatch(/^요청을 처리했어요\. \(현재 시간 · /);
    expect(deltaText(a.events)).toBe(a.result?.text);

    const bare = spyProvider([{ text: "" }]);
    const b = await drive(
      runAgentLoop(USER, signal(), makeDeps(bare.provider, [])),
    );
    expect(b.result?.text).toBe(EMPTY_REPLY_TEXT);
    expect(deltaText(b.events)).toBe(EMPTY_REPLY_TEXT);
  });

  it("closes a running chip as error when the LLM stream fails after tool_call_start", async () => {
    const failing: LlmProvider = {
      name: "failing",
      async *streamChat() {
        yield { type: "tool_call_start", id: "c9", name: "save_memo" };
        throw new Error("boom");
      },
    };
    const { events, result } = await drive(
      runAgentLoop(USER, signal(), makeDeps(failing, [memoTool().tool])),
    );
    expect(result).toBeNull();
    expect(events).toEqual([
      { type: "tool", id: "c9", name: "save_memo", status: "running" },
      {
        type: "tool",
        id: "c9",
        name: "save_memo",
        status: "error",
        summary: "중단됨",
      },
      expect.objectContaining({ type: "error", code: "upstream" }),
    ]);
  });

  it("closes a running chip when the response stops without executing tools (e.g. max_tokens)", async () => {
    const truncated: LlmProvider = {
      name: "truncated",
      async *streamChat() {
        yield { type: "delta", text: "메모를" };
        yield { type: "tool_call_start", id: "c7", name: "save_memo" };
        yield {
          type: "done",
          usage: { inputTokens: 1, outputTokens: 1 },
          model: "m",
          stopReason: "max_tokens",
          toolCalls: [],
        };
      },
    };
    const { events, result } = await drive(
      runAgentLoop(USER, signal(), makeDeps(truncated, [memoTool().tool])),
    );
    expect(toolEvents(events).at(-1)).toEqual({
      type: "tool",
      id: "c7",
      name: "save_memo",
      status: "error",
      summary: "실행되지 않음",
    });
    expect(result?.text).toBe("메모를");
  });

  describe("confirmation requests", () => {
    const deleteCall = (n: number) => ({
      name: "delete_memo",
      input: { memoId: `00000000-0000-4000-8000-00000000000${n}` },
    });
    const deleteTool = () =>
      createDeleteMemoTool({
        findMemo: async (_userId, id) => ({
          id,
          content: "우유",
          createdAt: new Date(0),
          fingerprint: "f",
        }),
      });

    it("makes at most 3 cards per turn; the 4th request gets too_many_calls", async () => {
      const { provider, calls } = spyProvider([
        { toolCalls: [deleteCall(1), deleteCall(2)] },
        { toolCalls: [deleteCall(3), deleteCall(4)] },
        { text: "확인해 주세요." },
      ]);
      const { result } = await drive(
        runAgentLoop(USER, signal(), makeDeps(provider, [deleteTool()])),
      );
      expect(result?.actions).toHaveLength(3);
      expect(result?.toolCalls.map((t) => t.status)).toEqual([
        "confirm_requested",
        "confirm_requested",
        "confirm_requested",
        "error",
      ]);
      expect(calls[2]?.messages.at(-1)).toMatchObject({
        results: [
          { isError: false },
          { isError: true, content: '{"error":"too_many_calls"}' },
        ],
      });
    });

    it("makes one card when the same target is requested twice", async () => {
      const { provider } = spyProvider([
        { toolCalls: [deleteCall(1), deleteCall(1)] },
        { text: "확인" },
      ]);
      const { result } = await drive(
        runAgentLoop(USER, signal(), makeDeps(provider, [deleteTool()])),
      );
      expect(result?.actions).toHaveLength(1);
    });

    it("never says it is done when the model returns an empty reply", async () => {
      const { provider } = spyProvider([
        { toolCalls: [deleteCall(1)] },
        { text: "" },
      ]);
      const { result } = await drive(
        runAgentLoop(USER, signal(), makeDeps(provider, [deleteTool()])),
      );
      expect(result?.text).toBe(CONFIRM_REPLY_TEXT);
    });
  });
});

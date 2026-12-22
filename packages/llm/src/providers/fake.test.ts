import { describe, expect, it } from "vitest";
import { LlmError, type LlmEvent } from "../types";
import { createFakeProvider, fakeReply } from "./fake";

async function collect(iterable: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const events: LlmEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

describe("fake provider", () => {
  const messages = [
    { role: "user", content: "안녕" },
    { role: "assistant", content: "네" },
    { role: "user", content: "두번째" },
  ] as const;

  it("streams the deterministic reply in small deltas then done", async () => {
    const provider = createFakeProvider({ delayMs: 0, chunkSize: 3 });
    const events = await collect(
      provider.streamChat(messages, {
        system: "s",
        signal: new AbortController().signal,
      }),
    );
    const deltas = events.filter((e) => e.type === "delta");
    expect(deltas.length).toBeGreaterThanOrEqual(2);
    expect(deltas.map((e) => e.text).join("")).toBe(
      "가짜 응답(맥락 3개): 두번째",
    );
    expect(events.at(-1)).toEqual({
      type: "done",
      usage: { inputTokens: 10, outputTokens: 10 },
      model: "fake",
      stopReason: "end",
      toolCalls: [],
    });
  });

  it("uses the last user message in the reply", () => {
    expect(fakeReply(messages)).toContain("두번째");
  });

  it("stops with LlmError(aborted) when the signal aborts", async () => {
    const provider = createFakeProvider({ delayMs: 50 });
    const controller = new AbortController();
    const pending = collect(
      provider.streamChat(messages, { system: "s", signal: controller.signal }),
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "aborted" });
    await expect(pending).rejects.toBeInstanceOf(LlmError);
  });
});

describe("fake provider tool calls", () => {
  const TOOLS = [
    "save_memo",
    "list_memos",
    "delete_memo",
    "get_current_time",
    "web_search",
  ].map((name) => ({
    name,
    description: name,
    inputSchema: { type: "object" },
  }));
  const opts = (extra: object = {}) => ({
    system: "s",
    signal: new AbortController().signal,
    tools: TOOLS,
    ...extra,
  });

  it("consumes the script one turn per call, then falls back to the default reply", async () => {
    const provider = createFakeProvider({
      delayMs: 0,
      script: [
        {
          text: "확인",
          toolCalls: [{ name: "save_memo", input: { content: "a" } }],
        },
        { text: "끝" },
      ],
    });
    const first = await collect(
      provider.streamChat([{ role: "user", content: "x" }], opts()),
    );
    expect(first[0]).toEqual({
      type: "tool_call_start",
      id: "fake_call_1",
      name: "save_memo",
    });
    expect(first.at(-1)).toMatchObject({
      type: "done",
      stopReason: "tool_use",
      toolCalls: [
        { id: "fake_call_1", name: "save_memo", input: { content: "a" } },
      ],
    });

    const second = await collect(
      provider.streamChat([{ role: "user", content: "x" }], opts()),
    );
    expect(second.at(-1)).toMatchObject({ stopReason: "end", toolCalls: [] });
    const third = await collect(
      provider.streamChat([{ role: "user", content: "x" }], opts()),
    );
    expect(
      third
        .filter((e) => e.type === "delta")
        .map((e) => e.text)
        .join(""),
    ).toBe("가짜 응답(맥락 1개): x");
  });

  it.each([
    ["우유 사기 메모해줘", "save_memo", { content: "우유 사기" }],
    ["메모 목록", "list_memos", {}],
    ["우유 메모 지워줘", "list_memos", { query: "우유" }],
    ["지금 몇 시야", "get_current_time", {}],
    ["오늘 시간 알려줘", "get_current_time", {}],
    ["자비스 검색해줘", "web_search", { query: "자비스" }],
    ["날씨 검색해서 메모해줘", "save_memo", { content: "날씨 검색해서" }],
  ])("keyword mode: %s → %s", async (message, name, input) => {
    const provider = createFakeProvider({ delayMs: 0 });
    const events = await collect(
      provider.streamChat([{ role: "user", content: message }], opts()),
    );
    expect(events.at(-1)).toMatchObject({
      stopReason: "tool_use",
      toolCalls: [{ name, input }],
    });
  });

  it("keyword mode does not call tools when toolChoice is none or the tool is not offered", async () => {
    const provider = createFakeProvider({ delayMs: 0 });
    const none = await collect(
      provider.streamChat(
        [{ role: "user", content: "우유 메모해줘" }],
        opts({ toolChoice: "none" }),
      ),
    );
    expect(none.at(-1)).toMatchObject({ stopReason: "end", toolCalls: [] });
    const noTools = await collect(
      provider.streamChat([{ role: "user", content: "우유 메모해줘" }], {
        system: "s",
        signal: new AbortController().signal,
      }),
    );
    expect(noTools.at(-1)).toMatchObject({ stopReason: "end", toolCalls: [] });
  });

  it.each([
    ["[1] id: 22222222-2222-4222-8222-222222222222 | 내용: 우유", true],
    ["조건에 맞는 메모가 없다.", false],
  ])("asks to delete the first listed memo: %s → %s", async (content, asks) => {
    const events = await collect(
      createFakeProvider({ delayMs: 0 }).streamChat(
        [
          { role: "user", content: "우유 메모 지워줘" },
          {
            role: "assistant",
            text: "",
            toolCalls: [{ id: "t1", name: "list_memos", input: {} }],
          },
          {
            role: "tool",
            results: [{ toolCallId: "t1", content, isError: false }],
          },
        ],
        opts(),
      ),
    );
    expect(events.at(-1)).toMatchObject({
      toolCalls: asks
        ? [
            {
              name: "delete_memo",
              input: { memoId: "22222222-2222-4222-8222-222222222222" },
            },
          ]
        : [],
    });
  });

  it("shows more of a list_* result (600 chars)", async () => {
    const provider = createFakeProvider({ delayMs: 0 });
    const events = await collect(
      provider.streamChat(
        [
          { role: "user", content: "메모 목록" },
          {
            role: "assistant",
            text: "",
            toolCalls: [{ id: "t1", name: "list_memos", input: {} }],
          },
          {
            role: "tool",
            results: [
              { toolCallId: "t1", content: "가".repeat(700), isError: false },
            ],
          },
        ],
        opts(),
      ),
    );
    const text = events.map((e) => (e.type === "delta" ? e.text : "")).join("");
    expect(text).toBe(`가짜 응답(도구 결과): ${"가".repeat(600)}`);
  });

  it("after a tool result, replies with a preview of the first result (120 chars)", async () => {
    const provider = createFakeProvider({ delayMs: 0 });
    const long = "가".repeat(200);
    const events = await collect(
      provider.streamChat(
        [
          { role: "user", content: "검색해줘" },
          {
            role: "assistant",
            text: "",
            toolCalls: [{ id: "c", name: "web_search", input: {} }],
          },
          {
            role: "tool",
            results: [{ toolCallId: "c", content: long, isError: false }],
          },
        ],
        opts(),
      ),
    );
    const text = events
      .filter((e) => e.type === "delta")
      .map((e) => e.text)
      .join("");
    expect(text).toBe(`가짜 응답(도구 결과): ${"가".repeat(120)}`);
    expect(events.at(-1)).toMatchObject({ stopReason: "end" });
  });
});

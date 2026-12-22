import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import type { LlmMessage, StreamChatOptions } from "../types";
import { createAnthropicProvider } from "./anthropic";
import { createFakeProvider } from "./fake";

const signal = new AbortController().signal;
const MEMORY = "<untrusted_data>기억</untrusted_data>";

async function sentMessages(
  messages: readonly LlmMessage[],
  memory?: string,
): Promise<unknown> {
  let sent: unknown;
  const stream = (params: { messages: unknown }) => {
    sent = params.messages;
    return {
      async *[Symbol.asyncIterator]() {},
      finalMessage: async () => ({
        model: "m",
        stop_reason: "end_turn",
        usage: { input_tokens: 1, output_tokens: 1 },
        content: [],
      }),
    };
  };
  const client = { messages: { stream } } as unknown as Pick<
    Anthropic,
    "messages"
  >;
  const provider = createAnthropicProvider({ client, model: "m" });
  for await (const _ of provider.streamChat(messages, {
    system: "sys",
    signal,
    memory,
  })) {
    // 끝까지 읽는다
  }
  return sent;
}

async function fakeText(message: string, opts: Partial<StreamChatOptions>) {
  const provider = createFakeProvider({ delayMs: 0 });
  const calls: unknown[] = [];
  let text = "";
  for await (const e of provider.streamChat(
    [{ role: "user", content: message }],
    { system: "", signal, ...opts },
  )) {
    if (e.type === "delta") text += e.text;
    if (e.type === "done") calls.push(...e.toolCalls);
  }
  return { text, calls };
}

describe("memory option", () => {
  const history: LlmMessage[] = [
    { role: "user", content: "처음" },
    { role: "assistant", content: "네" },
    { role: "user", content: "질문" },
  ];

  it("puts memory as a separate block before the last user message only", async () => {
    const toolTurn: LlmMessage[] = [
      ...history,
      {
        role: "assistant",
        text: "",
        toolCalls: [{ id: "c1", name: "t", input: {} }],
      },
      {
        role: "tool",
        results: [{ toolCallId: "c1", content: "결과", isError: false }],
      },
    ];
    const sent = await sentMessages(toolTurn, MEMORY);
    expect(sent).toMatchObject([
      { role: "user", content: "처음" },
      { role: "assistant", content: "네" },
      {
        role: "user",
        content: [
          { type: "text", text: MEMORY },
          { type: "text", text: "질문" },
        ],
      },
      { role: "assistant" },
      { role: "user", content: [{ type: "tool_result", content: "결과" }] },
    ]);
    expect(JSON.stringify(sent).split("기억")).toHaveLength(2);
  });

  it("sends the same request as before without memory", async () => {
    expect(await sentMessages(history)).toEqual(history);
  });

  it("fake: 지난 대화 … 찾아줘 searches with each word as a keyword", async () => {
    const tools = [
      { name: "search_conversations", description: "", inputSchema: {} },
    ];
    expect(
      (await fakeText("지난 대화 제주도 귤 찾아줘", { tools })).calls,
    ).toMatchObject([
      {
        name: "search_conversations",
        input: { query: "제주도 귤", keywords: ["제주도", "귤"] },
      },
    ]);
  });

  it("fake: 기억 확인 echoes memory, 기억해줘 calls remember_fact, 메모해줘 stays a memo", async () => {
    expect((await fakeText("기억 확인", { memory: MEMORY })).text).toBe(MEMORY);
    expect((await fakeText("기억 확인", {})).text).toBe("기억 없음");
    const tools = ["remember_fact", "save_memo"].map((name) => ({
      name,
      description: "",
      inputSchema: {},
    }));
    expect(
      (await fakeText("매운 거 못 먹어 기억해줘", { tools })).calls,
    ).toMatchObject([
      { name: "remember_fact", input: { content: "매운 거 못 먹어" } },
    ]);
    expect((await fakeText("우유 메모해줘", { tools })).calls).toMatchObject([
      { name: "save_memo" },
    ]);
  });
});

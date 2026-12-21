import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import type { LlmEvent } from "../types";
import { createAnthropicProvider, DEFAULT_ANTHROPIC_MODEL } from "./anthropic";

type StreamParams = Parameters<Anthropic["messages"]["stream"]>;

interface FakeStream {
  events: unknown[];
  final?: unknown;
  error?: unknown;
}

function fakeClient(script: FakeStream) {
  const calls: StreamParams[] = [];
  const stream = vi.fn((...args: StreamParams) => {
    calls.push(args);
    return {
      async *[Symbol.asyncIterator]() {
        for (const event of script.events) yield event;
        if (script.error !== undefined) throw script.error;
      },
      finalMessage: async () => script.final,
    };
  });
  const client = { messages: { stream } } as unknown as Pick<
    Anthropic,
    "messages"
  >;
  return { client, calls };
}

async function collect(iterable: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const events: LlmEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

const textDelta = (text: string) => ({
  type: "content_block_delta",
  index: 0,
  delta: { type: "text_delta", text },
});

const FINAL = {
  model: "claude-haiku-5-5",
  stop_reason: "end_turn",
  usage: { input_tokens: 12, output_tokens: 34 },
  content: [{ type: "text", text: "안녕" }],
};

describe("anthropic provider", () => {
  it("converts text deltas and final usage into LlmEvents", async () => {
    const { client, calls } = fakeClient({
      events: [
        { type: "message_start" },
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "thinking_delta", thinking: "" },
        },
        textDelta("안"),
        textDelta("녕"),
        { type: "message_stop" },
      ],
      final: FINAL,
    });
    const provider = createAnthropicProvider({
      client,
      model: DEFAULT_ANTHROPIC_MODEL,
    });
    const signal = new AbortController().signal;
    const events = await collect(
      provider.streamChat([{ role: "user", content: "hi" }], {
        system: "sys",
        signal,
      }),
    );

    expect(events).toEqual([
      { type: "delta", text: "안" },
      { type: "delta", text: "녕" },
      {
        type: "done",
        usage: { inputTokens: 12, outputTokens: 34 },
        model: "claude-haiku-5-5",
        stopReason: "end",
        toolCalls: [],
      },
    ]);
    const [params, options] = calls[0] ?? [];
    expect(params).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 1024,
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      output_config: { effort: "low" },
    });
    expect(options?.signal).toBe(signal);
  });

  it("maps a rate limit error to LlmError(rate_limited)", async () => {
    const { client } = fakeClient({
      events: [],
      error: new Anthropic.RateLimitError(
        429,
        undefined,
        "rate limited",
        new Headers(),
      ),
    });
    const provider = createAnthropicProvider({ client, model: "m" });
    await expect(
      collect(
        provider.streamChat([{ role: "user", content: "hi" }], {
          system: "s",
          signal: new AbortController().signal,
        }),
      ),
    ).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("maps other errors to LlmError(upstream) without leaking the original message", async () => {
    const { client } = fakeClient({
      events: [textDelta("partial")],
      error: new Error("401 invalid x-api-key sk-ant-qa-marker"),
    });
    const provider = createAnthropicProvider({ client, model: "m" });
    const pending = collect(
      provider.streamChat([{ role: "user", content: "hi" }], {
        system: "s",
        signal: new AbortController().signal,
      }),
    );
    await expect(pending).rejects.toMatchObject({ code: "upstream" });
    await pending.catch((error: unknown) => {
      expect(String(error)).not.toContain("sk-ant-qa-marker");
    });
  });

  it("maps an aborted request to LlmError(aborted)", async () => {
    const controller = new AbortController();
    controller.abort();
    const { client } = fakeClient({
      events: [],
      error: new Anthropic.APIUserAbortError(),
    });
    const provider = createAnthropicProvider({ client, model: "m" });
    await expect(
      collect(
        provider.streamChat([{ role: "user", content: "hi" }], {
          system: "s",
          signal: controller.signal,
        }),
      ),
    ).rejects.toMatchObject({ code: "aborted" });
  });

  it("maps an SDK user-abort error to LlmError(aborted) even if the signal looks live", async () => {
    const { client } = fakeClient({
      events: [],
      error: new Anthropic.APIUserAbortError(),
    });
    const provider = createAnthropicProvider({ client, model: "m" });
    await expect(
      collect(
        provider.streamChat([{ role: "user", content: "hi" }], {
          system: "s",
          signal: new AbortController().signal,
        }),
      ),
    ).rejects.toMatchObject({ code: "aborted" });
  });

  it("treats a refusal stop reason as LlmError(upstream)", async () => {
    const { client } = fakeClient({
      events: [],
      final: { ...FINAL, stop_reason: "refusal" },
    });
    const provider = createAnthropicProvider({ client, model: "m" });
    await expect(
      collect(
        provider.streamChat([{ role: "user", content: "hi" }], {
          system: "s",
          signal: new AbortController().signal,
        }),
      ),
    ).rejects.toMatchObject({ code: "upstream" });
  });

  describe("tool calling", () => {
    const TOOLS = [
      {
        name: "save_memo",
        description: "메모 저장",
        inputSchema: {
          type: "object",
          properties: { content: { type: "string" } },
          required: ["content"],
        },
      },
    ];
    const TOOL_FINAL_CONTENT = [
      {
        type: "thinking",
        thinking: "메모를 저장해야 한다",
        signature: "sig-abc",
      },
      { type: "text", text: "저장할게요." },
      {
        type: "tool_use",
        id: "toolu_1",
        name: "save_memo",
        input: { content: "우유" },
      },
    ];

    it("sends tools with tool_choice and reports tool_use as tool_call_start + done.toolCalls", async () => {
      const { client, calls } = fakeClient({
        events: [
          textDelta("저장할게요."),
          {
            type: "content_block_start",
            index: 2,
            content_block: {
              type: "tool_use",
              id: "toolu_1",
              name: "save_memo",
              input: {},
            },
          },
        ],
        final: {
          ...FINAL,
          stop_reason: "tool_use",
          content: TOOL_FINAL_CONTENT,
        },
      });
      const provider = createAnthropicProvider({ client, model: "m" });
      const events = await collect(
        provider.streamChat([{ role: "user", content: "우유 메모해줘" }], {
          system: "s",
          signal: new AbortController().signal,
          tools: TOOLS,
        }),
      );

      expect(events).toEqual([
        { type: "delta", text: "저장할게요." },
        { type: "tool_call_start", id: "toolu_1", name: "save_memo" },
        {
          type: "done",
          usage: { inputTokens: 12, outputTokens: 34 },
          model: "claude-haiku-5-5",
          stopReason: "tool_use",
          toolCalls: [
            { id: "toolu_1", name: "save_memo", input: { content: "우유" } },
          ],
          providerData: TOOL_FINAL_CONTENT,
        },
      ]);
      expect(calls[0]?.[0]).toMatchObject({
        tools: [
          {
            name: "save_memo",
            description: "메모 저장",
            input_schema: TOOLS[0]?.inputSchema,
          },
        ],
        tool_choice: { type: "auto" },
      });
    });

    it("passes toolChoice none and omits tools entirely when none are given", async () => {
      const withTools = fakeClient({
        events: [],
        final: { ...FINAL, content: [] },
      });
      await collect(
        createAnthropicProvider({
          client: withTools.client,
          model: "m",
        }).streamChat([{ role: "user", content: "hi" }], {
          system: "s",
          signal: new AbortController().signal,
          tools: TOOLS,
          toolChoice: "none",
        }),
      );
      expect(withTools.calls[0]?.[0]).toMatchObject({
        tool_choice: { type: "none" },
      });

      const without = fakeClient({
        events: [],
        final: { ...FINAL, content: [] },
      });
      await collect(
        createAnthropicProvider({
          client: without.client,
          model: "m",
        }).streamChat([{ role: "user", content: "hi" }], {
          system: "s",
          signal: new AbortController().signal,
        }),
      );
      const params = without.calls[0]?.[0];
      expect(params).not.toHaveProperty("tools");
      expect(params).not.toHaveProperty("tool_choice");
    });

    it("replays providerData unchanged (thinking signature kept) and sends tool results as tool_result blocks", async () => {
      const { client, calls } = fakeClient({
        events: [],
        final: { ...FINAL, content: [] },
      });
      const provider = createAnthropicProvider({ client, model: "m" });
      await collect(
        provider.streamChat(
          [
            { role: "user", content: "우유 메모해줘" },
            {
              role: "assistant",
              text: "저장할게요.",
              toolCalls: [
                {
                  id: "toolu_1",
                  name: "save_memo",
                  input: { content: "우유" },
                },
              ],
              providerData: TOOL_FINAL_CONTENT,
            },
            {
              role: "tool",
              results: [
                {
                  toolCallId: "toolu_1",
                  content: '{"id":"m1"}',
                  isError: false,
                },
                {
                  toolCallId: "toolu_2",
                  content: '{"error":"invalid_input"}',
                  isError: true,
                },
              ],
            },
          ],
          { system: "s", signal: new AbortController().signal, tools: TOOLS },
        ),
      );
      expect(calls[0]?.[0].messages).toEqual([
        { role: "user", content: "우유 메모해줘" },
        { role: "assistant", content: TOOL_FINAL_CONTENT },
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: "toolu_1",
              content: '{"id":"m1"}',
              is_error: false,
            },
            {
              type: "tool_result",
              tool_use_id: "toolu_2",
              content: '{"error":"invalid_input"}',
              is_error: true,
            },
          ],
        },
      ]);
    });

    it("rebuilds text + tool_use blocks when providerData is missing", async () => {
      const { client, calls } = fakeClient({
        events: [],
        final: { ...FINAL, content: [] },
      });
      const provider = createAnthropicProvider({ client, model: "m" });
      await collect(
        provider.streamChat(
          [
            { role: "user", content: "몇 시야" },
            {
              role: "assistant",
              text: "",
              toolCalls: [{ id: "c1", name: "get_current_time", input: {} }],
            },
            {
              role: "tool",
              results: [{ toolCallId: "c1", content: "{}", isError: false }],
            },
          ],
          { system: "s", signal: new AbortController().signal },
        ),
      );
      expect(calls[0]?.[0].messages[1]).toEqual({
        role: "assistant",
        content: [
          { type: "tool_use", id: "c1", name: "get_current_time", input: {} },
        ],
      });
    });

    it("maps stop reasons: max_tokens stays max_tokens, others become end", async () => {
      for (const [raw, mapped] of [
        ["max_tokens", "max_tokens"],
        ["stop_sequence", "end"],
        ["end_turn", "end"],
      ] as const) {
        const { client } = fakeClient({
          events: [],
          final: { ...FINAL, stop_reason: raw, content: [] },
        });
        const events = await collect(
          createAnthropicProvider({ client, model: "m" }).streamChat(
            [{ role: "user", content: "hi" }],
            { system: "s", signal: new AbortController().signal },
          ),
        );
        expect(events.at(-1)).toMatchObject({
          type: "done",
          stopReason: mapped,
          toolCalls: [],
        });
      }
    });
  });
});

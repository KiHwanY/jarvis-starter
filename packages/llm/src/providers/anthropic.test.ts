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
});

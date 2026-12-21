import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { streamWithTimeout } from "./stream-with-timeout";
import {
  type ChatMessage,
  LlmError,
  type LlmEvent,
  type LlmProvider,
} from "./types";

const MESSAGES: ChatMessage[] = [{ role: "user", content: "hi" }];

/** 스크립트대로 이벤트를 내보내고, "hang" 을 만나면 (signal 을 무시하고) 영원히 멈추는 provider. */
function scripted(
  steps: Array<LlmEvent | "hang">,
  seen: { signal?: AbortSignal } = {},
): LlmProvider {
  return {
    name: "scripted",
    async *streamChat(_messages, opts) {
      seen.signal = opts.signal;
      for (const step of steps) {
        if (step === "hang") {
          await new Promise(() => {});
        } else {
          yield step;
        }
      }
    },
  };
}

async function collect(iterable: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const events: LlmEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

const DONE: LlmEvent = {
  type: "done",
  usage: { inputTokens: 1, outputTokens: 2 },
  model: "m",
  stopReason: "end",
  toolCalls: [],
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("streamWithTimeout", () => {
  it("passes events through and clears timers when the provider finishes in time", async () => {
    const events = await collect(
      streamWithTimeout(
        scripted([{ type: "delta", text: "a" }, DONE]),
        MESSAGES,
        {
          system: "s",
          signal: new AbortController().signal,
        },
      ),
    );
    expect(events).toEqual([{ type: "delta", text: "a" }, DONE]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("fails with timeout and aborts upstream when the first token is late", async () => {
    const seen: { signal?: AbortSignal } = {};
    const pending = collect(
      streamWithTimeout(scripted(["hang"], seen), MESSAGES, {
        system: "s",
        signal: new AbortController().signal,
        firstTokenMs: 10_000,
      }),
    );
    const assertion = expect(pending).rejects.toMatchObject({
      code: "timeout",
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(seen.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the first-token timer after a delta and fails only at totalMs", async () => {
    const seen: { signal?: AbortSignal } = {};
    let settled = false;
    const pending = collect(
      streamWithTimeout(
        scripted([{ type: "delta", text: "a" }, "hang"], seen),
        MESSAGES,
        {
          system: "s",
          signal: new AbortController().signal,
          firstTokenMs: 10_000,
          totalMs: 60_000,
        },
      ),
    );
    pending.catch(() => {
      settled = true;
    });
    // 첫 delta 가 왔으므로 10초 시점에는 실패하지 않아야 한다(첫 토큰 타이머 해제 확인)
    await vi.advanceTimersByTimeAsync(10_000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(49_999);
    expect(settled).toBe(false);
    expect(seen.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).rejects.toMatchObject({ code: "timeout" });
    expect(seen.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("treats tool_call_start as the first token so a tool-only reply does not time out", async () => {
    let settled = false;
    const pending = collect(
      streamWithTimeout(
        scripted([{ type: "tool_call_start", id: "c1", name: "t" }, "hang"]),
        MESSAGES,
        {
          system: "s",
          signal: new AbortController().signal,
          firstTokenMs: 10_000,
          totalMs: 60_000,
        },
      ),
    );
    pending.catch(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(settled).toBe(false);
    const assertion = expect(pending).rejects.toMatchObject({
      code: "timeout",
    });
    await vi.advanceTimersByTimeAsync(50_000);
    await assertion;
  });

  it("passes tools and toolChoice through to the provider", async () => {
    let seen: { tools?: unknown; toolChoice?: unknown } = {};
    const provider: LlmProvider = {
      name: "spy",
      async *streamChat(_messages, opts) {
        seen = { tools: opts.tools, toolChoice: opts.toolChoice };
        yield DONE;
      },
    };
    const tools = [
      { name: "t", description: "d", inputSchema: { type: "object" } },
    ];
    await collect(
      streamWithTimeout(provider, MESSAGES, {
        system: "s",
        signal: new AbortController().signal,
        tools,
        toolChoice: "none",
      }),
    );
    expect(seen).toEqual({ tools, toolChoice: "none" });
  });

  it("aborts upstream and clears timers when the consumer stops early", async () => {
    const seen: { signal?: AbortSignal } = {};
    const stream = streamWithTimeout(
      scripted(
        [{ type: "delta", text: "a" }, { type: "delta", text: "b" }, DONE],
        seen,
      ),
      MESSAGES,
      { system: "s", signal: new AbortController().signal },
    );
    for await (const event of stream) {
      expect(event).toEqual({ type: "delta", text: "a" });
      break;
    }
    expect(seen.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("propagates an outer abort to the provider as LlmError(aborted)", async () => {
    const seen: { signal?: AbortSignal } = {};
    const outer = new AbortController();
    const pending = collect(
      streamWithTimeout(
        scripted([{ type: "delta", text: "a" }, "hang"], seen),
        MESSAGES,
        {
          system: "s",
          signal: outer.signal,
        },
      ),
    );
    const assertion = expect(pending).rejects.toMatchObject({
      code: "aborted",
    });
    await vi.advanceTimersByTimeAsync(1);
    outer.abort();
    await assertion;
    expect(seen.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("maps unknown provider errors to LlmError(upstream) without the original message", async () => {
    const provider: LlmProvider = {
      name: "broken",
      // biome-ignore lint/correctness/useYield: 첫 next() 에서 바로 실패하는 provider
      async *streamChat() {
        throw new Error("secret sk-ant-xyz in message");
      },
    };
    const pending = collect(
      streamWithTimeout(provider, MESSAGES, {
        system: "s",
        signal: new AbortController().signal,
      }),
    );
    await expect(pending).rejects.toBeInstanceOf(LlmError);
    await expect(pending).rejects.toMatchObject({ code: "upstream" });
    await expect(pending).rejects.not.toHaveProperty(
      "message",
      expect.stringContaining("sk-ant"),
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects immediately when the outer signal is already aborted", async () => {
    const outer = new AbortController();
    outer.abort();
    await expect(
      collect(
        streamWithTimeout(scripted([DONE]), MESSAGES, {
          system: "s",
          signal: outer.signal,
        }),
      ),
    ).rejects.toMatchObject({ code: "aborted" });
  });
});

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

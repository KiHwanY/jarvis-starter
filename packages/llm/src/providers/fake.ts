import {
  type ChatMessage,
  LlmError,
  type LlmEvent,
  type LlmProvider,
} from "../types";

export interface FakeProviderOptions {
  /** delta 사이 지연(ms). 기본 20. */
  delayMs?: number;
  /** delta 하나의 글자 수. 기본 3. */
  chunkSize?: number;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new LlmError("aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new LlmError("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function fakeReply(messages: readonly ChatMessage[]): string {
  const lastUser = messages.findLast((m) => m.role === "user");
  return `가짜 응답(맥락 ${messages.length}개): ${lastUser?.content ?? ""}`;
}

/** 키 없이 쓰는 결정적 공급자(개발·qa·테스트용, Q7). production 에서는 env 검증이 막는다. */
export function createFakeProvider(
  options: FakeProviderOptions = {},
): LlmProvider {
  const delayMs = options.delayMs ?? 20;
  const chunkSize = options.chunkSize ?? 3;
  return {
    name: "fake",
    async *streamChat(messages, opts): AsyncIterable<LlmEvent> {
      const text = Array.from(fakeReply(messages));
      for (let i = 0; i < text.length; i += chunkSize) {
        await sleep(delayMs, opts.signal);
        yield { type: "delta", text: text.slice(i, i + chunkSize).join("") };
      }
      yield {
        type: "done",
        usage: { inputTokens: 10, outputTokens: 10 },
        model: "fake",
      };
    },
  };
}

import {
  LlmError,
  type LlmEvent,
  type LlmMessage,
  type LlmProvider,
  type StreamChatOptions,
} from "./types";

export interface StreamWithTimeoutOptions extends StreamChatOptions {
  /** 첫 delta(또는 tool_call_start) 까지 허용 시간(ms). 기본 10,000. */
  firstTokenMs?: number;
  /** 전체 허용 시간(ms). 기본 60,000. */
  totalMs?: number;
}

/**
 * provider.streamChat 을 감싸 첫 토큰/전체 타임아웃과 외부 abort 를 적용한다.
 * 타임아웃·abort 시 업스트림 signal 을 abort 해 요청(과 과금)을 멈추고 LlmError 를 던진다.
 * provider 가 signal 을 무시하고 멈춰 있어도 타이머가 기다림을 끊는다.
 */
export async function* streamWithTimeout(
  provider: LlmProvider,
  messages: readonly LlmMessage[],
  options: StreamWithTimeoutOptions,
): AsyncGenerator<LlmEvent> {
  const {
    firstTokenMs = 10_000,
    totalMs = 60_000,
    signal: outer,
    ...rest
  } = options;
  if (outer.aborted) throw new LlmError("aborted");

  const upstream = new AbortController();
  let reason: "timeout" | "aborted" | undefined;
  const stop = (why: "timeout" | "aborted") => {
    reason ??= why;
    upstream.abort();
  };
  const onOuterAbort = () => stop("aborted");
  outer.addEventListener("abort", onOuterAbort, { once: true });
  let firstTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(
    () => stop("timeout"),
    firstTokenMs,
  );
  const totalTimer = setTimeout(() => stop("timeout"), totalMs);

  const stopped = new Promise<never>((_, reject) => {
    upstream.signal.addEventListener(
      "abort",
      () => reject(new LlmError(reason ?? "aborted")),
      {
        once: true,
      },
    );
  });
  stopped.catch(() => {}); // 끝까지 기다리지 않는 경우의 unhandled rejection 방지

  const iterator = provider
    .streamChat(messages, { ...rest, signal: upstream.signal })
    [Symbol.asyncIterator]();
  let finished = false;
  try {
    while (true) {
      const next = await Promise.race([iterator.next(), stopped]);
      if (next.done) {
        finished = true;
        return;
      }
      // 툴 호출만 하는 응답은 delta 없이 tool_call_start 로 시작한다. 이것도 첫 토큰으로 본다.
      if (next.value.type !== "done" && firstTimer !== undefined) {
        clearTimeout(firstTimer);
        firstTimer = undefined;
      }
      yield next.value;
    }
  } catch (error) {
    if (reason !== undefined) throw new LlmError(reason);
    if (error instanceof LlmError) throw error;
    throw new LlmError("upstream");
  } finally {
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
    outer.removeEventListener("abort", onOuterAbort);
    if (!finished) {
      upstream.abort();
      // 멈춘 provider 를 기다리지 않는다. 정리 실패는 무시해도 된다(이미 abort 됨).
      iterator.return?.().catch(() => {});
    }
  }
}

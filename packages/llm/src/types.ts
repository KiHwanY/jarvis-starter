export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export type LlmEvent =
  | { type: "delta"; text: string }
  | { type: "done"; usage: LlmUsage; model: string };

export interface StreamChatOptions {
  system: string;
  signal: AbortSignal;
  maxOutputTokens?: number;
}

export interface LlmProvider {
  readonly name: string;
  streamChat(
    messages: readonly ChatMessage[],
    opts: StreamChatOptions,
  ): AsyncIterable<LlmEvent>;
}

export type LlmErrorCode = "timeout" | "rate_limited" | "upstream" | "aborted";

/** LLM 호출 실패. 메시지에는 API 키·요청 본문·업스트림 원문을 넣지 않는다(코드만). */
export class LlmError extends Error {
  readonly code: LlmErrorCode;

  constructor(code: LlmErrorCode) {
    super(`LLM request failed: ${code}`);
    this.name = "LlmError";
    this.code = code;
  }
}

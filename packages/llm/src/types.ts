export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

/** LLM 에게 보여줄 툴 정의. inputSchema 는 JSON Schema(type: "object"). 공급자 중립. */
export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/** 모델이 요청한 툴 호출. input 은 외부 입력이므로 실행 전에 반드시 Zod 로 검증한다. */
export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface ToolResultPart {
  toolCallId: string;
  content: string;
  isError: boolean;
}

/** 툴을 호출한 assistant 턴. providerData 는 공급자가 원본 그대로 재생해야 하는 데이터(불투명). */
export interface AssistantToolTurn {
  role: "assistant";
  text: string;
  toolCalls: ToolCall[];
  providerData?: unknown;
}

export interface ToolResultsMessage {
  role: "tool";
  results: ToolResultPart[];
}

export type LlmMessage = ChatMessage | AssistantToolTurn | ToolResultsMessage;

export type StopReason = "end" | "tool_use" | "max_tokens";

export type LlmEvent =
  | { type: "delta"; text: string }
  /** 툴 호출이 시작됐다는 조기 신호(UI 표시용). 입력은 done.toolCalls 에서 확정된다. */
  | { type: "tool_call_start"; id: string; name: string }
  | {
      type: "done";
      usage: LlmUsage;
      model: string;
      stopReason: StopReason;
      toolCalls: ToolCall[];
      providerData?: unknown;
    };

export type ToolChoice = "auto" | "none";

export interface StreamChatOptions {
  system: string;
  /**
   * 사용자 기억. wrapUntrusted 를 거친 글만 받는다. 시스템 프롬프트에 섞지 않고
   * 마지막 사용자 메시지 앞의 별도 블록으로 보낸다.
   */
  memory?: string | undefined;
  signal: AbortSignal;
  maxOutputTokens?: number;
  tools?: readonly ToolSpec[];
  /** 기본: tools 가 있으면 "auto". */
  toolChoice?: ToolChoice;
}

export interface LlmProvider {
  readonly name: string;
  streamChat(
    messages: readonly LlmMessage[],
    opts: StreamChatOptions,
  ): AsyncIterable<LlmEvent>;
}

export function isToolTurn(message: LlmMessage): message is AssistantToolTurn {
  return message.role === "assistant" && "toolCalls" in message;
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

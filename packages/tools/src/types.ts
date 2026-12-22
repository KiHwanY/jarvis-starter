import type { ToolSpec } from "@jarvis/llm";
import type { ConfirmActionKind } from "@jarvis/shared/actions";
import type { z } from "zod";

export interface ToolContext {
  userId: string;
  conversationId: string;
  /** 한 사용자 메시지(에이전트 루프 1회)를 가리키는 id. 같은 턴 안의 중복 실행 방지에 쓴다. */
  turnId: string;
  /** 이번 턴에 저장된 사용자 메시지 원문과 id. LLM 이 만든 글이 사용자의 말인지 검사할 때 쓴다. */
  userMessage: string;
  userMessageId: string;
  now(): Date;
  /** 턴 abort 와 툴 타임아웃이 합쳐진 signal. execute 는 오래 걸리는 I/O 에 넘겨야 한다. */
  signal: AbortSignal;
}

export interface Tool<I, O> {
  /** /^[a-z][a-z0-9_]{0,63}$/ */
  name: string;
  /** LLM 에게 보이는 설명(언제 쓰고 언제 쓰지 말지 포함). */
  description: string;
  /** .strict() 객체 스키마. 모델이 보낸 입력은 반드시 이걸로 검증한 뒤 execute 에 넘긴다. */
  inputSchema: z.ZodType<I>;
  /** 되돌리기 어려운 동작이면 true. true 면 실행되지 않는다(fail-closed). 확인 절차에 연결하려면 defineConfirmTool 을 쓴다. */
  requiresConfirmation: boolean;
  /** true 면 결과를 wrapUntrusted 로 감싸 LLM 에 전달한다(외부 데이터). */
  untrustedOutput: boolean;
  timeoutMs: number;
  execute(input: I, ctx: ToolContext): Promise<O>;
  /** LLM 이 볼 문자열. */
  toModelContent(output: O): string;
  /** UI·DB 용 짧은 한국어 요약. 예: "메모 저장 · 우유 사기" */
  summarize(input: I, output: O): string;
}

/** 실행 결과(성공·입력 오류·확인 필요로 차단). execute 예외는 그대로 던진다(runTool 이 코드화). */
export type ToolRunOutcome =
  | { kind: "ok"; modelContent: string; summary: string }
  | { kind: "invalid_input"; paths: string[] }
  | { kind: "blocked" };

/** 확인 카드 초안. 문구는 서버가 DB 의 실제 대상으로 만든다. */
export interface ActionDraft {
  kind: ConfirmActionKind;
  targetId: string;
  /** 실행할 때 대상이 그대로인지 비교하는 값. */
  fingerprint: string;
  detail: string;
  caption: string;
}

export type ToolPrepareOutcome =
  | { kind: "ready"; draft: ActionDraft; summary: string }
  | { kind: "invalid_input"; paths: string[] }
  | { kind: "not_found" };

/** 제네릭을 지운 등록 형태. Map 에 서로 다른 툴을 담기 위해 쓴다(any 금지 대응). */
export interface RegisteredTool {
  name: string;
  spec: ToolSpec;
  requiresConfirmation: boolean;
  timeoutMs: number;
  /**
   * runTool 전용. 직접 부르면 타임아웃·오류 코드화가 빠진다.
   * requiresConfirmation 툴은 여기서도 실행 없이 blocked 를 돌려준다(이중 방어).
   */
  run(rawInput: unknown, ctx: ToolContext): Promise<ToolRunOutcome>;
  /** runTool 전용, 읽기만 한다. requiresConfirmation 툴의 확인 카드 초안을 만든다. 없으면 blocked. */
  prepare?(rawInput: unknown, ctx: ToolContext): Promise<ToolPrepareOutcome>;
}

export type ToolRegistry = ReadonlyMap<string, RegisteredTool>;

export type ToolRunStatus = "ok" | "error" | "blocked" | "confirm_requested";

export type ToolErrorCode =
  | "unknown_tool"
  | "invalid_input"
  | "timeout"
  | "aborted"
  | "tool_failed"
  | "too_many_calls"
  | "confirmation_required"
  | "target_not_found"
  | "rejected";

export type RejectReason =
  "not_in_message" | "message_too_long" | "sensitive_number" | "memory_full";

/** 툴이 규칙에 따라 실행을 거절할 때 던진다. runTool 이 이유 코드를 LLM 에 돌려준다. */
export class ToolRejectedError extends Error {
  readonly reason: RejectReason;

  constructor(reason: RejectReason) {
    super(`tool rejected: ${reason}`);
    this.name = "ToolRejectedError";
    this.reason = reason;
  }
}

export interface ToolRunResult {
  status: ToolRunStatus;
  /** 오류일 때만. */
  errorCode?: ToolErrorCode;
  /** LLM 에 tool_result 로 돌려줄 문자열. 오류면 {"error": code} JSON. */
  modelContent: string;
  summary: string;
  durationMs: number;
  /** confirm_requested 일 때만. */
  draft?: ActionDraft;
}

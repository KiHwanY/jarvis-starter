import "server-only";
import {
  LlmError,
  type LlmErrorCode,
  type LlmEvent,
  type LlmMessage,
  type LlmProvider,
  streamWithTimeout,
  type ToolResultPart,
} from "@jarvis/llm";
import {
  type ActionDraft,
  runTool,
  type ToolRegistry,
  type ToolRunResult,
  toolErrorResult,
} from "@jarvis/tools";
import {
  type ChatErrorCode,
  type ChatStreamEvent,
  chatErrorEvent,
} from "../lib/chat-types";

/** 한 턴(사용자 메시지 1개)의 상한(Q4). 마지막 호출은 toolChoice "none" 이라 루프가 끝난다. */
export const MAX_LLM_CALLS = 4;
export const MAX_TOOL_CALLS_PER_RESPONSE = 3;
/** 한 턴에 띄울 수 있는 확인 카드 수. 많으면 사용자가 읽지 않고 누르기 쉽다. */
export const MAX_CONFIRMATIONS_PER_TURN = 3;
export const TURN_DEADLINE_MS = 90_000;
export const CONFIRM_REPLY_TEXT = "아래에서 확인해 주세요.";
export const EMPTY_REPLY_TEXT = "답변을 만들지 못했어요. 다시 시도해 주세요.";

export interface AgentLoopDeps {
  provider: LlmProvider;
  registry: ToolRegistry;
  system: string;
  /** 사용자 기억(wrapUntrusted 를 거친 글). 한 턴의 모든 LLM 호출에 같은 내용을 보낸다. */
  memory?: string | undefined;
  userId: string;
  conversationId: string;
  /** 턴마다 전역 유일(crypto.randomUUID). save_memo 중복 방지 키(설계 계약). */
  turnId: string;
  userMessage: string;
  userMessageId: string;
  limits: { requests: number; tokens: number };
  /** 첫 호출은 runChat 이 이미 예약했다. 그 예약 시각. */
  firstReservedAt: Date;
  reserveRequest(
    userId: string,
    limits: { requests: number; tokens: number },
    at?: Date,
  ): Promise<{ ok: true } | { ok: false; reason: "requests" | "tokens" }>;
  addTokens(userId: string, tokens: number, at?: Date): Promise<void>;
  now(): Date;
  log(line: string): void;
  timeouts?: { firstTokenMs?: number; totalMs?: number };
  /** 테스트용. 기본 TURN_DEADLINE_MS. */
  turnDeadlineMs?: number;
}

export interface ToolCallLog {
  seq: number;
  name: string;
  status: ToolRunResult["status"];
  input: unknown;
  summary: string;
  durationMs: number;
}

export interface AgentTurn {
  text: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
  toolCalls: ToolCallLog[];
  /** 사용자 확인을 기다리는 작업. 턴이 저장될 때 함께 저장한다. */
  actions: ActionDraft[];
}

/** 끝까지 갔으면 AgentTurn, 오류·abort 로 멈췄으면 null(이미 error 이벤트를 냈거나 보낼 곳이 없음). */
export type AgentLoopResult = AgentTurn | null;

type DoneEvent = Extract<LlmEvent, { type: "done" }>;

/**
 * 에이전트 루프: LLM 호출 → (tool_use 면) 툴 순차 실행 → 결과를 붙여 다시 호출 … 최대 MAX_LLM_CALLS 회.
 * 클라이언트로 보낼 delta·tool·error 이벤트를 yield 하고, 저장할 턴 정보를 return 한다.
 * LLM 호출마다 요청 1건을 예약하고(Q3, 첫 호출은 runChat 예약 사용) 끝날 때마다 토큰을 합산한다.
 */
export async function* runAgentLoop(
  context: readonly LlmMessage[],
  signal: AbortSignal,
  deps: AgentLoopDeps,
): AsyncGenerator<ChatStreamEvent, AgentLoopResult> {
  const deadline = new AbortController();
  const timer = setTimeout(
    () => deadline.abort(),
    deps.turnDeadlineMs ?? TURN_DEADLINE_MS,
  );
  const turnSignal = AbortSignal.any([signal, deadline.signal]);
  const specs = [...deps.registry.values()].map((tool) => tool.spec);
  const messages: LlmMessage[] = [...context];
  const toolLogs: ToolCallLog[] = [];
  const drafts: ActionDraft[] = [];
  let text = "";
  let inputTokens = 0;
  let outputTokens = 0;
  let model = "";
  /** running 칩을 보냈지만 아직 결과를 안 보낸 툴 호출(id → name). */
  const running = new Map<string, string>();

  /** 남은 running 칩을 error 로 닫는다(화면에 "실행 중"이 남지 않게). */
  function* settleRunning(summary: string): Generator<ChatStreamEvent> {
    for (const [id, name] of running) {
      yield { type: "tool", id, name, status: "error", summary };
    }
    running.clear();
  }

  /** 바깥 abort 면 조용히 끝내고(null), 턴 마감이면 timeout 오류를 낸다. */
  function stopCode(code: LlmErrorCode): ChatErrorCode | null {
    if (signal.aborted) return null;
    if (deadline.signal.aborted) return "timeout";
    return code === "aborted" ? null : code;
  }

  try {
    for (let call = 0; call < MAX_LLM_CALLS; call += 1) {
      const isLast = call === MAX_LLM_CALLS - 1;
      let reservedAt = deps.firstReservedAt;
      if (call > 0) {
        reservedAt = deps.now();
        const reservation = await deps.reserveRequest(
          deps.userId,
          deps.limits,
          reservedAt,
        );
        if (!reservation.ok) {
          deps.log(
            `[chat] daily limit exceeded mid-turn reason=${reservation.reason}`,
          );
          yield chatErrorEvent("daily_limit");
          return null;
        }
      }

      let callText = "";
      let done: DoneEvent | undefined;
      try {
        for await (const event of streamWithTimeout(deps.provider, messages, {
          system: deps.system,
          memory: deps.memory,
          signal: turnSignal,
          tools: specs,
          toolChoice: isLast ? "none" : "auto",
          ...deps.timeouts,
        })) {
          if (event.type === "delta") {
            // 호출 사이 문단을 나눈다. 화면(delta 이어붙이기)과 저장 텍스트가 같도록 delta 로 보낸다.
            if (callText === "" && text !== "") {
              text += "\n\n";
              yield { type: "delta", text: "\n\n" };
            }
            callText += event.text;
            text += event.text;
            yield { type: "delta", text: event.text };
          } else if (event.type === "tool_call_start") {
            if (!isLast) {
              running.set(event.id, event.name);
              yield {
                type: "tool",
                id: event.id,
                name: event.name,
                status: "running",
              };
            }
          } else {
            done = event;
          }
        }
      } catch (error) {
        const code = stopCode(
          error instanceof LlmError ? error.code : "upstream",
        );
        deps.log(`[chat] llm error code=${code ?? "aborted"} call=${call + 1}`);
        if (code !== null) {
          yield* settleRunning("중단됨");
          yield chatErrorEvent(code);
        }
        return null;
      }
      if (done === undefined) {
        deps.log("[chat] llm error code=upstream (no done event)");
        yield* settleRunning("중단됨");
        yield chatErrorEvent("upstream");
        return null;
      }

      inputTokens += done.usage.inputTokens;
      outputTokens += done.usage.outputTokens;
      model = done.model;
      // 호출이 끝날 때마다 합산한다(뒤에서 실패해도 누락 없음). 예약한 날짜 기준.
      await deps.addTokens(
        deps.userId,
        done.usage.inputTokens + done.usage.outputTokens,
        reservedAt,
      );

      if (
        isLast ||
        done.stopReason !== "tool_use" ||
        done.toolCalls.length === 0
      ) {
        // 예: max_tokens 로 툴 호출이 잘린 경우. 실행하지 않은 칩을 닫는다.
        yield* settleRunning("실행되지 않음");
        break;
      }

      // Anthropic 은 모든 tool_use 에 대응하는 tool_result 를 요구한다. 건너뛴 호출에도 error 결과를 넣는다.
      const results: ToolResultPart[] = [];
      for (const [index, toolCall] of done.toolCalls.entries()) {
        if (turnSignal.aborted) break; // 남은 툴은 돌지 않는다(어차피 이 턴은 저장하지 않음)
        const result =
          index < MAX_TOOL_CALLS_PER_RESPONSE &&
          !(
            deps.registry.get(toolCall.name)?.requiresConfirmation === true &&
            drafts.length >= MAX_CONFIRMATIONS_PER_TURN
          )
            ? await runTool(deps.registry, toolCall, {
                userId: deps.userId,
                conversationId: deps.conversationId,
                turnId: deps.turnId,
                userMessage: deps.userMessage,
                userMessageId: deps.userMessageId,
                now: deps.now,
                signal: turnSignal,
              })
            : toolErrorResult("too_many_calls");
        const { draft } = result;
        // 같은 대상을 두 번 요청해도 카드는 한 장만 만든다.
        if (
          draft !== undefined &&
          !drafts.some(
            (d) => d.kind === draft.kind && d.targetId === draft.targetId,
          )
        ) {
          drafts.push(draft);
        }
        deps.log(
          `[tool] ${toolCall.name} ${result.status}${result.errorCode === undefined ? "" : ` ${result.errorCode}`} ${result.durationMs}ms`,
        );
        toolLogs.push({
          seq: toolLogs.length,
          name: toolCall.name,
          status: result.status,
          input: toolCall.input,
          summary: result.summary,
          durationMs: result.durationMs,
        });
        results.push({
          toolCallId: toolCall.id,
          content: result.modelContent,
          isError:
            result.status !== "ok" && result.status !== "confirm_requested",
        });
        running.delete(toolCall.id);
        yield {
          type: "tool",
          id: toolCall.id,
          name: toolCall.name,
          status: result.status,
          summary: result.summary,
        };
      }
      if (turnSignal.aborted) {
        const code = stopCode("aborted");
        deps.log(`[chat] turn stopped during tools code=${code ?? "aborted"}`);
        if (code !== null) {
          yield* settleRunning("중단됨");
          yield chatErrorEvent(code);
        }
        return null;
      }
      messages.push(
        {
          role: "assistant",
          text: callText,
          toolCalls: done.toolCalls,
          ...(done.providerData === undefined
            ? {}
            : { providerData: done.providerData }),
        },
        { role: "tool", results },
      );
    }
  } finally {
    clearTimeout(timer);
  }

  // 빈 assistant 메시지를 저장하면 다음 턴에 공급자가 거부할 수 있다(빈 content). 대체 문구를 보내고 저장한다.
  if (text.trim() === "") {
    if (drafts.length > 0) text = CONFIRM_REPLY_TEXT;
    else if (toolLogs.length > 0) {
      text = `요청을 처리했어요. (${toolLogs.map((t) => t.summary).join(", ")})`;
    } else text = EMPTY_REPLY_TEXT;
    yield { type: "delta", text };
  }

  return {
    text,
    inputTokens,
    outputTokens,
    model,
    toolCalls: toolLogs,
    actions: drafts,
  };
}

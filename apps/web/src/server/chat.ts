import "server-only";
import {
  buildContext,
  buildSystemPrompt,
  type ChatMessage,
  type LlmProvider,
} from "@jarvis/llm";
import type { ActionView } from "@jarvis/shared/actions";
import type { ActionDraft, ToolRegistry } from "@jarvis/tools";
import {
  type ChatRequest,
  type ChatStreamEvent,
  chatErrorEvent,
  DAILY_LIMIT_MESSAGE,
} from "../lib/chat-types";
import {
  type AgentLoopResult,
  runAgentLoop,
  type ToolCallLog,
} from "./agent-loop";
import { buildMemoryContext, type MemoryItem } from "./memory-context";

/** runChat 이 쓰는 외부 의존성. 테스트에서는 mock 으로 바꾼다. */
export interface ChatDeps {
  userId: string;
  limits: { requests: number; tokens: number };
  getProvider(): LlmProvider;
  getTools(): ToolRegistry;
  /** 턴마다 전역 유일 id(crypto.randomUUID). */
  newTurnId(): string;
  getConversation(userId: string, id: string): Promise<{ id: string } | null>;
  createConversation(userId: string, title: string): Promise<{ id: string }>;
  listMessages(conversationId: string, limit?: number): Promise<ChatMessage[]>;
  addMessage(message: {
    conversationId: string;
    role: "user";
    content: string;
  }): Promise<{ id: string }>;
  /** 이 대화의 최근 확인 작업(최신 먼저). LLM 이 진행 상태를 알게 하는 데만 쓴다. */
  listActions(
    userId: string,
    conversationId: string,
    limit?: number,
  ): Promise<(ActionView & { createdAt: Date })[]>;
  /** 사용자 기억(최신 먼저). 실패하거나 늦으면 기억 없이 답한다. */
  listMemories(userId: string): Promise<MemoryItem[]>;
  saveAssistantTurn(turn: {
    userId: string;
    conversationId: string;
    content: string;
    inputTokens: number;
    outputTokens: number;
    model: string;
    toolCalls: readonly ToolCallLog[];
    actions: readonly ActionDraft[];
  }): Promise<{ id: string; actions: ActionView[] }>;
  reserveRequest(
    userId: string,
    limits: { requests: number; tokens: number },
    at?: Date,
  ): Promise<{ ok: true } | { ok: false; reason: "requests" | "tokens" }>;
  addTokens(userId: string, tokens: number, at?: Date): Promise<void>;
  now(): Date;
  log(line: string): void;
  timeouts?: { firstTokenMs?: number; totalMs?: number };
  /** 테스트용. 기본 MEMORY_TIMEOUT_MS. */
  memoryTimeoutMs?: number;
}

export type ChatResult =
  | { type: "json"; status: 404; body: { error: "not_found" } }
  | {
      type: "json";
      status: 429;
      body: { error: "daily_limit_exceeded"; message: string };
    }
  | {
      type: "stream";
      conversationId: string;
      events: AsyncGenerator<ChatStreamEvent>;
    };

const HISTORY_LIMIT = 40;
const TITLE_LENGTH = 40;
const RECENT_ACTIONS_LIMIT = 5;
const MEMORY_TIMEOUT_MS = 1_000;

function titleOf(message: string): string {
  return Array.from(message).slice(0, TITLE_LENGTH).join("");
}

/** 기억을 못 읽어도 채팅은 되어야 한다. 오류나 시간 초과면 로그만 남기고 undefined. */
async function loadMemory(deps: ChatDeps): Promise<string | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new DOMException("memory timeout", "TimeoutError")),
        deps.memoryTimeoutMs ?? MEMORY_TIMEOUT_MS,
      );
    });
    return buildMemoryContext(
      await Promise.race([deps.listMemories(deps.userId), timeout]),
    );
  } catch (error) {
    deps.log(
      `[memory] load failed: ${error instanceof Error ? error.name : "unknown"}`,
    );
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 채팅 1회 처리. 스트림 시작 전 오류(404·429)는 JSON 결과로, 그 뒤는 NDJSON 이벤트로 돌려준다.
 * 순서: 대화 확인(404) → 일일 한도 예약(429, 이때는 아무것도 저장하지 않음) → 새 대화 생성 →
 * user 메시지 저장 → 맥락 구성 → 에이전트 루프(LLM ↔ 툴, 호출마다 예약·토큰 합산).
 * 완료 시에만 assistant 메시지 + 툴 기록을 저장한다(Q9). 오류·abort 면 저장하지 않는다.
 */
export async function runChat(
  input: ChatRequest,
  signal: AbortSignal,
  deps: ChatDeps,
): Promise<ChatResult> {
  const startedAt = Date.now();

  if (input.conversationId !== undefined) {
    const existing = await deps.getConversation(
      deps.userId,
      input.conversationId,
    );
    if (existing === null) {
      return { type: "json", status: 404, body: { error: "not_found" } };
    }
  }

  const reservedAt = deps.now();
  const reservation = await deps.reserveRequest(
    deps.userId,
    deps.limits,
    reservedAt,
  );
  if (!reservation.ok) {
    deps.log(`[chat] daily limit exceeded reason=${reservation.reason}`);
    return {
      type: "json",
      status: 429,
      body: { error: "daily_limit_exceeded", message: DAILY_LIMIT_MESSAGE },
    };
  }

  const conversationId =
    input.conversationId ??
    (await deps.createConversation(deps.userId, titleOf(input.message))).id;
  const userMessage = await deps.addMessage({
    conversationId,
    role: "user",
    content: input.message,
  });
  const [history, recentActions, memory] = await Promise.all([
    deps.listMessages(conversationId, HISTORY_LIMIT),
    deps.listActions(deps.userId, conversationId, RECENT_ACTIONS_LIMIT),
    loadMemory(deps),
  ]);
  const context = buildContext(
    history.map((m) => ({ role: m.role, content: m.content })),
  );
  const provider = deps.getProvider();

  const tools = deps.getTools();
  const turnId = deps.newTurnId();
  deps.log(`[chat] pre-llm ${Date.now() - startedAt}ms`);

  async function* events(): AsyncGenerator<ChatStreamEvent> {
    yield { type: "meta", conversationId };
    const loop = runAgentLoop(context, signal, {
      provider,
      registry: tools,
      system: buildSystemPrompt({
        now: reservedAt,
        inputMode: input.inputMode,
        actions: recentActions,
      }),
      memory,
      userId: deps.userId,
      conversationId,
      turnId,
      userMessage: input.message,
      userMessageId: userMessage.id,
      limits: deps.limits,
      firstReservedAt: reservedAt,
      reserveRequest: deps.reserveRequest,
      addTokens: deps.addTokens,
      now: deps.now,
      log: deps.log,
      ...(deps.timeouts === undefined ? {} : { timeouts: deps.timeouts }),
    });
    let result: AgentLoopResult;
    try {
      // yield* 는 클라이언트가 끊을 때의 return() 을 루프까지 전달해 정리(finally)를 보장한다.
      // LLM 요청을 바로 끊는 것은 signal(req.signal) 전파다.
      result = yield* loop;
    } catch (error) {
      deps.log(
        `[chat] loop failed: ${error instanceof Error ? error.name : "unknown"}`,
      );
      yield chatErrorEvent("upstream");
      return;
    }
    if (result === null) return; // 오류 이벤트는 루프가 이미 냈다(abort 면 보낼 곳이 없음).
    let actions: ActionView[];
    try {
      ({ actions } = await deps.saveAssistantTurn({
        userId: deps.userId,
        conversationId,
        content: result.text,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        model: result.model,
        toolCalls: result.toolCalls,
        actions: result.actions,
      }));
    } catch (error) {
      deps.log(
        `[chat] persist failed: ${error instanceof Error ? error.name : "unknown"}`,
      );
      yield chatErrorEvent("upstream");
      return;
    }
    for (const action of actions) yield { type: "action", action };
    yield { type: "done" };
  }

  return { type: "stream", conversationId, events: events() };
}

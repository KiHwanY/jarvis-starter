import "server-only";
import {
  buildContext,
  type ChatMessage,
  LlmError,
  type LlmEvent,
  type LlmProvider,
  SYSTEM_PROMPT,
  streamWithTimeout,
} from "@jarvis/llm";
import {
  CHAT_ERROR_MESSAGES,
  type ChatErrorCode,
  type ChatRequest,
  type ChatStreamEvent,
  DAILY_LIMIT_MESSAGE,
} from "../lib/chat-types";

/** runChat 이 쓰는 외부 의존성. 테스트에서는 mock 으로 바꾼다. */
export interface ChatDeps {
  userId: string;
  limits: { requests: number; tokens: number };
  getProvider(): LlmProvider;
  getConversation(userId: string, id: string): Promise<{ id: string } | null>;
  createConversation(userId: string, title: string): Promise<{ id: string }>;
  listMessages(conversationId: string, limit?: number): Promise<ChatMessage[]>;
  addMessage(message: {
    conversationId: string;
    role: "user" | "assistant";
    content: string;
    inputTokens?: number;
    outputTokens?: number;
    model?: string;
  }): Promise<{ id: string }>;
  reserveRequest(
    userId: string,
    limits: { requests: number; tokens: number },
    at?: Date,
  ): Promise<{ ok: true } | { ok: false; reason: "requests" | "tokens" }>;
  addTokens(userId: string, tokens: number, at?: Date): Promise<void>;
  now(): Date;
  log(line: string): void;
  timeouts?: { firstTokenMs?: number; totalMs?: number };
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

function titleOf(message: string): string {
  return Array.from(message).slice(0, TITLE_LENGTH).join("");
}

/**
 * 채팅 1회 처리. 스트림 시작 전 오류(404·429)는 JSON 결과로, 그 뒤는 NDJSON 이벤트로 돌려준다.
 * 순서: 대화 확인(404) → 일일 한도 예약(429, 이때는 아무것도 저장하지 않음) → 새 대화 생성 →
 * user 메시지 저장 → 맥락 구성 → LLM 스트림. 완료 시에만 assistant 저장 + 토큰 합산(Q9).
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
  await deps.addMessage({
    conversationId,
    role: "user",
    content: input.message,
  });
  const history = await deps.listMessages(conversationId, HISTORY_LIMIT);
  const context = buildContext(
    history.map((m) => ({ role: m.role, content: m.content })),
  );
  const provider = deps.getProvider();
  deps.log(`[chat] pre-llm ${Date.now() - startedAt}ms`);

  async function* events(): AsyncGenerator<ChatStreamEvent> {
    yield { type: "meta", conversationId };
    let text = "";
    let done: Extract<LlmEvent, { type: "done" }> | undefined;
    try {
      for await (const event of streamWithTimeout(provider, context, {
        system: SYSTEM_PROMPT,
        signal,
        ...deps.timeouts,
      })) {
        if (event.type === "delta") {
          text += event.text;
          yield { type: "delta", text: event.text };
        } else if (event.type === "done") {
          // 툴은 아직 넘기지 않으므로 tool_call_start 는 오지 않는다(T4 에이전트 루프에서 처리).
          done = event;
        }
      }
    } catch (error) {
      const code = error instanceof LlmError ? error.code : "upstream";
      deps.log(`[chat] llm error code=${code}`);
      if (code === "aborted") return; // 클라이언트가 끊었다. 보낼 곳이 없다.
      yield errorEvent(code);
      return;
    }
    if (done === undefined) {
      deps.log("[chat] llm error code=upstream (no done event)");
      yield errorEvent("upstream");
      return;
    }
    try {
      await deps.addMessage({
        conversationId,
        role: "assistant",
        content: text,
        inputTokens: done.usage.inputTokens,
        outputTokens: done.usage.outputTokens,
        model: done.model,
      });
      // 예약한 날짜에 합산한다(자정을 넘긴 요청 대비).
      await deps.addTokens(
        deps.userId,
        done.usage.inputTokens + done.usage.outputTokens,
        reservedAt,
      );
    } catch (error) {
      deps.log(
        `[chat] persist failed: ${error instanceof Error ? error.name : "unknown"}`,
      );
      yield errorEvent("upstream");
      return;
    }
    yield { type: "done" };
  }

  return { type: "stream", conversationId, events: events() };
}

function errorEvent(code: ChatErrorCode): ChatStreamEvent {
  return { type: "error", code, message: CHAT_ERROR_MESSAGES[code] };
}

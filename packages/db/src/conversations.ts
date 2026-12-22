import "server-only";
import type { ActionView } from "@jarvis/shared/actions";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "./client";
import { insertPendingActions, type NewPendingAction } from "./pending-actions";
import {
  type Conversation,
  type ConversationSummary,
  conversations,
  messages,
  type StoredMessage,
  type StoredToolCall,
  toolCalls,
} from "./schema";

export type NewMessage = Pick<
  StoredMessage,
  "conversationId" | "role" | "content"
> &
  Partial<Pick<StoredMessage, "inputTokens" | "outputTokens" | "model">>;

export async function createConversation(
  userId: string,
  title: string,
): Promise<{ id: string }> {
  const [row] = await db
    .insert(conversations)
    .values({ userId, title })
    .returning({ id: conversations.id });
  if (row === undefined) throw new Error("conversation insert returned no row");
  return row;
}

/** 소유자가 다르거나 없으면 null. */
export async function getConversation(
  userId: string,
  id: string,
): Promise<Conversation | null> {
  const [row] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** 최근 갱신 순. 기본 50개. */
export function listConversations(
  userId: string,
  limit = 50,
): Promise<ConversationSummary[]> {
  return db
    .select({
      id: conversations.id,
      title: conversations.title,
      updatedAt: conversations.updatedAt,
    })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(limit);
}

/** 가장 최근 limit 개를 시간순(오래된 것 먼저)으로 돌려준다. */
export async function listMessages(
  conversationId: string,
  limit = 200,
): Promise<StoredMessage[]> {
  const latest = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return latest.reverse();
}

/** 메시지를 저장하고 같은 트랜잭션에서 대화의 updated_at 을 갱신한다. */
export function addMessage(message: NewMessage): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(messages)
      .values(message)
      .returning({ id: messages.id });
    if (row === undefined) throw new Error("message insert returned no row");
    await tx
      .update(conversations)
      .set({ updatedAt: sql`now()` }) // DB 시계로 통일(created_at 과 같은 기준)
      .where(eq(conversations.id, message.conversationId));
    return row;
  });
}

export type ToolCallStatus = StoredToolCall["status"];

export interface ToolCallRecord {
  seq: number;
  name: string;
  status: ToolCallStatus;
  input: unknown;
  summary: string;
  durationMs: number;
}

export interface AssistantTurn {
  userId: string;
  conversationId: string;
  content: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
  toolCalls: readonly ToolCallRecord[];
  /** 이 턴에서 사용자 확인을 기다리는 작업. */
  actions: readonly NewPendingAction[];
}

/** assistant 메시지와 그 턴의 툴 실행 기록·확인 대기 작업을 한 트랜잭션으로 저장하고 대화 updated_at 을 갱신한다. */
export function saveAssistantTurn(
  turn: AssistantTurn,
): Promise<{ id: string; actions: ActionView[] }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(messages)
      .values({
        conversationId: turn.conversationId,
        role: "assistant",
        content: turn.content,
        inputTokens: turn.inputTokens,
        outputTokens: turn.outputTokens,
        model: turn.model,
      })
      .returning({ id: messages.id });
    if (row === undefined) throw new Error("message insert returned no row");
    if (turn.toolCalls.length > 0) {
      await tx.insert(toolCalls).values(
        turn.toolCalls.map((call) => ({
          messageId: row.id,
          seq: call.seq,
          name: call.name,
          status: call.status,
          // jsonb 는 undefined 를 담지 못한다. 모델이 입력을 안 보낸 경우를 null 로 둔다.
          input: call.input ?? null,
          summary: call.summary,
          durationMs: call.durationMs,
        })),
      );
    }
    const actions = await insertPendingActions(
      tx,
      { userId: turn.userId, messageId: row.id },
      turn.actions,
    );
    await tx
      .update(conversations)
      .set({ updatedAt: sql`now()` })
      .where(eq(conversations.id, turn.conversationId));
    return { id: row.id, actions };
  });
}

export interface StoredToolCallSummary {
  messageId: string;
  seq: number;
  name: string;
  status: ToolCallStatus;
  summary: string;
}

/** 대화의 툴 실행 기록(화면 복원용). 입력·출력 원문은 돌려주지 않는다. */
export function listToolCalls(
  conversationId: string,
): Promise<StoredToolCallSummary[]> {
  return db
    .select({
      messageId: toolCalls.messageId,
      seq: toolCalls.seq,
      name: toolCalls.name,
      status: toolCalls.status,
      summary: toolCalls.summary,
    })
    .from(toolCalls)
    .innerJoin(messages, eq(messages.id, toolCalls.messageId))
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(toolCalls.messageId), asc(toolCalls.seq));
}

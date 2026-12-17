import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "./client";
import {
  type Conversation,
  type ConversationSummary,
  conversations,
  messages,
  type StoredMessage,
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

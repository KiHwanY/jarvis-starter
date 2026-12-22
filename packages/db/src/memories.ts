import "server-only";
import { and, count, desc, eq } from "drizzle-orm";
import { db, limitWait } from "./client";
import { hideTurnsFromSearch } from "./conversation-search";
import { type Memory, memories, messages, users } from "./schema";

export type InsertMemoryResult =
  { kind: "saved" | "duplicate"; count: number } | { kind: "full" };

/**
 * 기억 1건 저장. 같은 글이 이미 있으면 duplicate, limit 건이 차 있으면 full(자동으로 지우지 않는다).
 * 사용자 행을 잠가, 동시에 저장해도 limit 를 넘지 않는다. no key update 라서 새 대화·메모 저장(FK 검사)은 막지 않는다.
 */
export function insertMemory(
  memory: { userId: string; content: string; sourceMessageId: string },
  limit: number,
): Promise<InsertMemoryResult> {
  return db.transaction(async (tx): Promise<InsertMemoryResult> => {
    await limitWait(tx);
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, memory.userId))
      .for("no key update");
    const [total] = await tx
      .select({ value: count() })
      .from(memories)
      .where(eq(memories.userId, memory.userId));
    const saved = total?.value ?? 0;
    const [existing] = await tx
      .select({ id: memories.id })
      .from(memories)
      .where(
        and(
          eq(memories.userId, memory.userId),
          eq(memories.content, memory.content),
        ),
      );
    if (existing !== undefined) return { kind: "duplicate", count: saved };
    if (saved >= limit) return { kind: "full" };
    await tx.insert(memories).values(memory);
    return { kind: "saved", count: saved + 1 };
  });
}

/** 최신순. conversationId 는 기억하게 된 대화(원본 메시지가 지워졌으면 null). */
export function listMemories(
  userId: string,
  limit = 100,
): Promise<
  (Pick<Memory, "id" | "content" | "createdAt"> & {
    conversationId: string | null;
  })[]
> {
  return db.transaction(async (tx) => {
    await limitWait(tx);
    return tx
      .select({
        id: memories.id,
        content: memories.content,
        createdAt: memories.createdAt,
        conversationId: messages.conversationId,
      })
      .from(memories)
      .leftJoin(messages, eq(messages.id, memories.sourceMessageId))
      .where(eq(memories.userId, userId))
      .orderBy(desc(memories.createdAt), desc(memories.id))
      .limit(limit);
  });
}

/**
 * 사용자가 기억 화면에서 고른 1건을 지우고, 그 말이 나온 지난 대화를 검색에서 뺀다(대화 글은 남긴다).
 * 없거나 남의 것이면 null. LLM 툴에 연결하지 않는다.
 */
export function deleteMemory(
  userId: string,
  id: string,
): Promise<{ hiddenTurns: number } | null> {
  return db.transaction(async (tx) => {
    await limitWait(tx, 10); // 사용자의 모든 메시지를 훑는다. 화면은 15초 기다린다.
    const [deleted] = await tx
      .delete(memories)
      .where(and(eq(memories.id, id), eq(memories.userId, userId)))
      .returning({
        content: memories.content,
        sourceMessageId: memories.sourceMessageId,
      });
    if (deleted === undefined) return null;
    return { hiddenTurns: await hideTurnsFromSearch(tx, userId, deleted) };
  });
}

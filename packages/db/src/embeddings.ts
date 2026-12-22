import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, limitWait } from "./client";
import { kstDay } from "./kst-day";
import { embeddingUsageDaily, messageEmbeddings, messages } from "./schema";
import { assertPositiveInteger } from "./usage-guards";

export interface TurnEmbedding {
  questionId: string;
  answerId: string;
  embedding: number[];
}

/**
 * 차례별 벡터를 저장한다. 임베딩하는 동안 기억이 지워져 검색에서 빠진 차례는 저장하지 않는다.
 * 두 메시지를 잠가 두므로, 동시에 지우는 쪽은 저장이 끝난 뒤 그 벡터까지 지운다.
 */
export async function saveTurnEmbeddings(
  userId: string,
  model: string,
  turns: readonly TurnEmbedding[],
): Promise<void> {
  if (turns.length === 0) return;
  await db.transaction(async (tx) => {
    await limitWait(tx, 3);
    const rows = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          inArray(
            messages.id,
            turns.flatMap((turn) => [turn.questionId, turn.answerId]),
          ),
          eq(messages.searchable, true),
        ),
      )
      .orderBy(messages.id)
      .for("share");
    const searchable = new Set(rows.map((row) => row.id));
    const values = turns
      .filter((t) => searchable.has(t.questionId) && searchable.has(t.answerId))
      .map((t) => ({
        messageId: t.answerId,
        userId,
        model,
        embedding: t.embedding,
      }));
    if (values.length === 0) return;
    // 두 검색이 같은 차례를 동시에 색인해도 먼저 저장한 것을 둔다.
    await tx.insert(messageEmbeddings).values(values).onConflictDoNothing();
  });
}

/** 외부로 보낼 글자 수를 원자적으로 예약한다. 더해도 한도 이하일 때만 더한다. */
export async function reserveEmbeddingChars(
  userId: string,
  chars: number,
  limit: number,
  at: Date = new Date(),
): Promise<{ ok: boolean }> {
  assertPositiveInteger("embedding chars", chars);
  assertPositiveInteger("embedding char limit", limit);
  // 그날 첫 INSERT 는 setWhere 를 거치지 않으므로 여기서 먼저 거절한다.
  if (chars > limit) return { ok: false };
  const reserved = await db
    .insert(embeddingUsageDaily)
    .values({ userId, day: kstDay(at), chars })
    .onConflictDoUpdate({
      target: [embeddingUsageDaily.userId, embeddingUsageDaily.day],
      set: { chars: sql`${embeddingUsageDaily.chars} + ${chars}` },
      setWhere: sql`${embeddingUsageDaily.chars} + ${chars} <= ${limit}`,
    })
    .returning({ day: embeddingUsageDaily.day });
  return { ok: reserved.length > 0 };
}

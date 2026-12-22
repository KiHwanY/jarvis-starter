import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "./client";
import { memoFingerprint } from "./fingerprint";
import { type Memo, memos } from "./schema";

/** 메모 1건 저장. 길이(1~1000자)는 툴의 Zod 검증과 DB CHECK 가 이중으로 막는다. */
export async function insertMemo(memo: {
  userId: string;
  conversationId: string;
  content: string;
}): Promise<{ id: string; createdAt: Date }> {
  const [row] = await db
    .insert(memos)
    .values(memo)
    .returning({ id: memos.id, createdAt: memos.createdAt });
  if (row === undefined) throw new Error("memo insert returned no row");
  return row;
}

/** 최신순. query 는 대소문자를 무시한 부분 일치이고, LIKE 가 아니라서 % 와 _ 도 글자 그대로 찾는다. */
export function listMemos(
  userId: string,
  options: { query?: string; limit: number },
): Promise<Pick<Memo, "id" | "content" | "createdAt">[]> {
  const { query, limit } = options;
  return db
    .select({
      id: memos.id,
      content: memos.content,
      createdAt: memos.createdAt,
    })
    .from(memos)
    .where(
      and(
        eq(memos.userId, userId),
        query === undefined
          ? undefined
          : sql`position(lower(${query}) in lower(${memos.content})) > 0`,
      ),
    )
    .orderBy(desc(memos.createdAt), desc(memos.id))
    .limit(limit);
}

/** 소유자가 다르거나 없으면 null. fingerprint 는 확인 카드의 대상이 그대로인지 비교할 때 쓴다. */
export async function findMemo(
  userId: string,
  id: string,
): Promise<
  (Pick<Memo, "id" | "content" | "createdAt"> & { fingerprint: string }) | null
> {
  const [row] = await db
    .select({
      id: memos.id,
      content: memos.content,
      createdAt: memos.createdAt,
    })
    .from(memos)
    .where(and(eq(memos.id, id), eq(memos.userId, userId)));
  return row === undefined
    ? null
    : { ...row, fingerprint: memoFingerprint(row) };
}

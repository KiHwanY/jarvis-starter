import "server-only";
import { db } from "./client";
import { memos } from "./schema";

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

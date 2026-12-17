import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "./client";
import { kstDay } from "./kst-day";
import { llmUsageDaily } from "./schema";
import { assertTokenCount, assertUsageLimits } from "./usage-guards";

export interface UsageLimits {
  requests: number;
  tokens: number;
}

export type ReserveResult =
  { ok: true } | { ok: false; reason: "requests" | "tokens" };

/**
 * LLM 호출 전에 오늘(KST) 요청 1건을 원자적으로 예약한다(Q4).
 * 한도 안이면 request_count 를 1 올리고 ok. 요청 수나 토큰 수가 이미 한도면 아무것도 바꾸지 않고 거절한다.
 * 단일 UPSERT 문이라 동시 요청이 와도 한도를 넘겨 예약되지 않는다.
 */
export async function reserveRequest(
  userId: string,
  limits: UsageLimits,
  at: Date = new Date(),
): Promise<ReserveResult> {
  // 첫 INSERT 경로는 setWhere 를 거치지 않으므로 한도가 양수임을 먼저 보장한다.
  assertUsageLimits(limits);
  const day = kstDay(at);
  const reserved = await db
    .insert(llmUsageDaily)
    .values({ userId, day, requestCount: 1, tokenCount: 0 })
    .onConflictDoUpdate({
      target: [llmUsageDaily.userId, llmUsageDaily.day],
      set: { requestCount: sql`${llmUsageDaily.requestCount} + 1` },
      setWhere: sql`${llmUsageDaily.requestCount} < ${limits.requests} and ${llmUsageDaily.tokenCount} < ${limits.tokens}`,
    })
    .returning({ requestCount: llmUsageDaily.requestCount });
  if (reserved.length > 0) return { ok: true };

  const [current] = await db
    .select({ requestCount: llmUsageDaily.requestCount })
    .from(llmUsageDaily)
    .where(and(eq(llmUsageDaily.userId, userId), eq(llmUsageDaily.day, day)))
    .limit(1);
  const overRequests =
    current === undefined || current.requestCount >= limits.requests;
  return { ok: false, reason: overRequests ? "requests" : "tokens" };
}

/** 완료된 응답의 토큰(입력+출력)을 at(KST) 날짜 사용량에 더한다. 호출자는 예약 시각을 넘겨 같은 날에 합산한다. */
export async function addTokens(
  userId: string,
  tokens: number,
  at: Date = new Date(),
): Promise<void> {
  // 값은 공급자 응답(외부 입력)에서 온다. 음수·소수·NaN 이 사용량을 줄이거나 쿼리를 깨지 않게 한다.
  assertTokenCount(tokens);
  const day = kstDay(at);
  await db
    .insert(llmUsageDaily)
    .values({ userId, day, requestCount: 0, tokenCount: tokens })
    .onConflictDoUpdate({
      target: [llmUsageDaily.userId, llmUsageDaily.day],
      set: { tokenCount: sql`${llmUsageDaily.tokenCount} + ${tokens}` },
    });
}

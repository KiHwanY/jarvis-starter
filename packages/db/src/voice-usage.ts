import "server-only";
import { sql } from "drizzle-orm";
import { db } from "./client";
import { kstDay } from "./kst-day";
import { voiceUsageDaily } from "./schema";
import {
  assertNonNegativeInteger,
  assertPositiveInteger,
} from "./usage-guards";

export interface SttLimits {
  requests: number;
  seconds: number;
}

/**
 * STT 호출 전에 오늘(KST) 요청 1건을 원자적으로 예약한다. 요청 수와 초가 모두 한도 미만일 때만 +1.
 * 초는 호출이 끝나야 알 수 있어, 진행 중이던 요청만큼은 초 한도를 넘을 수 있다.
 */
export async function reserveStt(
  userId: string,
  limits: SttLimits,
  at: Date = new Date(),
): Promise<{ ok: boolean }> {
  // 첫 INSERT 경로는 setWhere 를 거치지 않으므로 한도가 양수임을 먼저 보장한다.
  assertPositiveInteger("stt request limit", limits.requests);
  assertPositiveInteger("stt second limit", limits.seconds);
  const reserved = await db
    .insert(voiceUsageDaily)
    .values({ userId, day: kstDay(at), sttRequestCount: 1 })
    .onConflictDoUpdate({
      target: [voiceUsageDaily.userId, voiceUsageDaily.day],
      set: { sttRequestCount: sql`${voiceUsageDaily.sttRequestCount} + 1` },
      setWhere: sql`${voiceUsageDaily.sttRequestCount} < ${limits.requests} and ${voiceUsageDaily.sttSeconds} < ${limits.seconds}`,
    })
    .returning({ day: voiceUsageDaily.day });
  return { ok: reserved.length > 0 };
}

/** 인식한 오디오 길이를 at(KST) 날짜 사용량에 더한다. 호출자는 예약 시각을 넘겨 같은 날에 합산한다. */
export async function addSttSeconds(
  userId: string,
  seconds: number,
  at: Date = new Date(),
): Promise<void> {
  // 공급자 응답(외부 입력)에서 온 값이 사용량을 줄이거나 쿼리를 깨지 않게 한다.
  assertNonNegativeInteger("stt seconds", seconds);
  await db
    .insert(voiceUsageDaily)
    .values({ userId, day: kstDay(at), sttSeconds: seconds })
    .onConflictDoUpdate({
      target: [voiceUsageDaily.userId, voiceUsageDaily.day],
      set: { sttSeconds: sql`${voiceUsageDaily.sttSeconds} + ${seconds}` },
    });
}

/** TTS 호출 전에 읽을 글자 수를 원자적으로 예약한다. 더해도 한도 이하일 때만 더한다. */
export async function reserveTtsChars(
  userId: string,
  chars: number,
  limit: number,
  at: Date = new Date(),
): Promise<{ ok: boolean }> {
  assertPositiveInteger("tts chars", chars);
  assertPositiveInteger("tts char limit", limit);
  // 그날 첫 INSERT 는 setWhere 를 거치지 않으므로 여기서 먼저 거절한다.
  if (chars > limit) return { ok: false };
  const reserved = await db
    .insert(voiceUsageDaily)
    .values({ userId, day: kstDay(at), ttsChars: chars })
    .onConflictDoUpdate({
      target: [voiceUsageDaily.userId, voiceUsageDaily.day],
      set: { ttsChars: sql`${voiceUsageDaily.ttsChars} + ${chars}` },
      setWhere: sql`${voiceUsageDaily.ttsChars} + ${chars} <= ${limit}`,
    })
    .returning({ day: voiceUsageDaily.day });
  return { ok: reserved.length > 0 };
}

import "server-only";
import { env } from "@jarvis/shared/env";
import { sql as query } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { pingSql } from "./ping";
import * as schema from "./schema";

// postgres.js 는 첫 쿼리 때 연결하므로 import 만으로는 접속하지 않는다.
const sql = postgres(env.DATABASE_URL, { max: 10, connect_timeout: 5 });

export const db: PostgresJsDatabase<typeof schema> = drizzle({
  client: sql,
  schema,
});

/**
 * SELECT 1. timeoutMs(기본 2000) 내 응답 없거나 에러면 false. throw 하지 않는다.
 * 실패 사유는 서버 로그에 에러 코드/이름만 남긴다(연결 문자열·메시지 미포함).
 */
export function pingDb(timeoutMs = 2000): Promise<boolean> {
  return pingSql(sql, timeoutMs, (reason) => {
    console.error(`[db] ping failed: ${reason}`);
  });
}

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * 부르는 쪽이 기다림을 끊어도 쿼리는 계속 돌며 연결을 붙잡는다. DB 쪽에서도 끊어 연결 고갈과,
 * 화면에는 "시간 초과"인데 나중에 저장되는 일을 막는다.
 */
export async function limitWait(tx: Tx, seconds = 1): Promise<void> {
  await tx.execute(
    query`select set_config('statement_timeout', ${`${seconds}s`}, true)`,
  );
}

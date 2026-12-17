import type { Sql } from "postgres";

/** ping 실패 사유. 연결 문자열·비밀번호가 섞이지 않도록 에러 코드/이름만 담는다. */
export type PingFailureReason = "timeout" | (string & {});

function reasonOf(error: unknown): PingFailureReason {
  if (typeof error === "object" && error !== null) {
    if ("code" in error && typeof error.code === "string") {
      return error.code;
    }
    if (error instanceof Error) {
      return error.name;
    }
  }
  return "unknown";
}

/**
 * `SELECT 1` 로 DB 응답을 확인한다. timeoutMs 안에 응답이 없거나 에러가 나면 false.
 * 절대 throw 하지 않는다. 타임아웃이면 쿼리를 cancel 해 풀 연결을 붙잡지 않게 한다.
 * server-only 가 없는 순수 모듈이라 단위 테스트 대상이다.
 */
export async function pingSql(
  sql: Sql,
  timeoutMs: number,
  onFailure?: (reason: PingFailureReason) => void,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = sql`SELECT 1`;
  const query = pending.then(
    () => true,
    (error: unknown) => {
      onFailure?.(reasonOf(error));
      return false;
    },
  );
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      onFailure?.("timeout");
      pending.cancel();
      resolve(false);
    }, timeoutMs);
  });
  try {
    return await Promise.race([query, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

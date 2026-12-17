import { z } from "zod";

/** 서버 전용 환경변수 스키마. server-only 를 import 하지 않는 순수 모듈이라 단위 테스트 대상이다. */
export const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class EnvValidationError extends Error {
  readonly keys: readonly string[];

  constructor(keys: readonly string[]) {
    super(`Invalid environment variables: ${keys.join(", ")}`);
    this.name = "EnvValidationError";
    this.keys = keys;
  }
}

/**
 * 환경변수를 검증한다. 실패하면 EnvValidationError 를 throw 한다.
 * 에러 메시지에는 문제가 된 "키 이름"만 넣고 값은 절대 넣지 않는다(비밀값 노출 방지).
 */
export function parseEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (result.success) {
    return result.data;
  }
  const keys = [
    ...new Set(result.error.issues.map((issue) => issue.path.join("."))),
  ].sort();
  throw new EnvValidationError(keys);
}

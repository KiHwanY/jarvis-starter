import { z } from "zod";

/** 선택 키는 빈 문자열(`KEY=`)을 "설정 안 함"으로 본다. .env 파일의 빈 자리표시 줄을 허용하기 위함. */
const optionalNonEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    schema.optional(),
  );

/** 빈 문자열(`KEY=`)이면 기본값을 쓴다. */
const emptyAsDefault = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema);

/** 경로·끝 슬래시·계정 정보 없는 https 주소인지. 브라우저가 보내는 Origin 과 글자 그대로 비교할 수 있는 형태만 받는다. */
const isHttpsOrigin = (value: string) =>
  URL.canParse(value) &&
  value.startsWith("https://") &&
  new URL(value).origin === value;

/** 서버 전용 환경변수 스키마. server-only 를 import 하지 않는 순수 모듈이라 단위 테스트 대상이다. */
export const serverEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    // 배포 접근 제한. 둘 다 있으면 그 주소와 Tailscale 계정 1개만, 둘 다 없으면 이 컴퓨터에서만 연다.
    APP_ORIGIN: optionalNonEmpty(z.string().refine(isHttpsOrigin)),
    APP_ALLOWED_LOGIN: optionalNonEmpty(z.string().regex(/^[\x21-\x7e]+$/)),
    // 1단계 LLM 설정. LLM_PROVIDER 는 기본값 없이 명시적으로 선택한다.
    LLM_PROVIDER: z.enum(["anthropic", "fake"]),
    ANTHROPIC_API_KEY: optionalNonEmpty(z.string().min(20)),
    LLM_MODEL: optionalNonEmpty(z.string().min(1)),
    LLM_DAILY_REQUEST_LIMIT: emptyAsDefault(
      z.coerce.number().int().positive().default(200),
    ),
    LLM_DAILY_TOKEN_LIMIT: emptyAsDefault(
      z.coerce.number().int().positive().default(300_000),
    ),
    // 2단계 웹 검색. 기본값 없이 명시적으로 선택한다(Q2).
    WEB_SEARCH_PROVIDER: z.enum(["tavily", "fake"]),
    TAVILY_API_KEY: optionalNonEmpty(z.string().min(20)),
    // 3단계 음성. 두 공급자 모두 기본값 없이 명시적으로 선택한다(Q2). off 는 음성 없이 쓴다.
    STT_PROVIDER: z.enum(["elevenlabs", "fake", "off"]),
    TTS_PROVIDER: z.enum(["elevenlabs", "fake", "off"]),
    ELEVENLABS_API_KEY: optionalNonEmpty(z.string().min(20)),
    STT_MODEL: optionalNonEmpty(z.string().min(1)),
    TTS_MODEL: optionalNonEmpty(z.string().min(1)),
    // 요청 URL 경로에 들어가므로 영숫자만 받는다.
    TTS_VOICE_ID: optionalNonEmpty(z.string().regex(/^[A-Za-z0-9]+$/)),
    VOICE_DAILY_STT_REQUEST_LIMIT: emptyAsDefault(
      z.coerce.number().int().positive().default(100),
    ),
    VOICE_DAILY_STT_SECOND_LIMIT: emptyAsDefault(
      z.coerce.number().int().positive().default(1800),
    ),
    VOICE_DAILY_TTS_CHAR_LIMIT: emptyAsDefault(
      z.coerce.number().int().positive().default(10_000),
    ),
    // 6단계 의미 검색. 기본값 off 는 대화 글을 외부로 보내지 않는 쪽이라 명시하지 않아도 된다.
    EMBEDDING_PROVIDER: emptyAsDefault(
      z.enum(["voyage", "fake", "off"]).default("off"),
    ),
    VOYAGE_API_KEY: optionalNonEmpty(z.string().min(20)),
    // 잘못 적은 주소로 키와 대화 글이 가지 않게 두 곳만 받는다.
    VOYAGE_BASE_URL: emptyAsDefault(
      z
        .enum(["https://api.voyageai.com", "https://ai.mongodb.com"])
        .default("https://api.voyageai.com"),
    ),
    EMBEDDING_MODEL: optionalNonEmpty(z.string().min(1)),
    EMBEDDING_DAILY_CHAR_LIMIT: emptyAsDefault(
      z.coerce.number().int().positive().default(500_000),
    ),
  })
  .superRefine((env, ctx) => {
    if (
      (env.APP_ORIGIN === undefined) !==
      (env.APP_ALLOWED_LOGIN === undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        path: [
          env.APP_ORIGIN === undefined ? "APP_ORIGIN" : "APP_ALLOWED_LOGIN",
        ],
        message: "APP_ORIGIN and APP_ALLOWED_LOGIN must be set together",
      });
    }
    if (
      env.LLM_PROVIDER === "anthropic" &&
      env.ANTHROPIC_API_KEY === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message: "required when LLM_PROVIDER=anthropic",
      });
    }
    if (env.NODE_ENV === "production" && env.LLM_PROVIDER === "fake") {
      ctx.addIssue({
        code: "custom",
        path: ["LLM_PROVIDER"],
        message: "fake provider is not allowed in production",
      });
    }
    if (
      env.WEB_SEARCH_PROVIDER === "tavily" &&
      env.TAVILY_API_KEY === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["TAVILY_API_KEY"],
        message: "required when WEB_SEARCH_PROVIDER=tavily",
      });
    }
    if (env.NODE_ENV === "production" && env.WEB_SEARCH_PROVIDER === "fake") {
      ctx.addIssue({
        code: "custom",
        path: ["WEB_SEARCH_PROVIDER"],
        message: "fake search is not allowed in production",
      });
    }
    if (
      (env.STT_PROVIDER === "elevenlabs" ||
        env.TTS_PROVIDER === "elevenlabs") &&
      env.ELEVENLABS_API_KEY === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["ELEVENLABS_API_KEY"],
        message: "required when STT_PROVIDER or TTS_PROVIDER is elevenlabs",
      });
    }
    if (env.TTS_PROVIDER === "elevenlabs" && env.TTS_VOICE_ID === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["TTS_VOICE_ID"],
        message: "required when TTS_PROVIDER=elevenlabs",
      });
    }
    if (
      env.EMBEDDING_PROVIDER === "voyage" &&
      env.VOYAGE_API_KEY === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["VOYAGE_API_KEY"],
        message: "required when EMBEDDING_PROVIDER=voyage",
      });
    }
    if (env.NODE_ENV === "production" && env.EMBEDDING_PROVIDER === "fake") {
      ctx.addIssue({
        code: "custom",
        path: ["EMBEDDING_PROVIDER"],
        message: "fake embeddings are not allowed in production",
      });
    }
    for (const key of ["STT_PROVIDER", "TTS_PROVIDER"] as const) {
      if (env.NODE_ENV === "production" && env[key] === "fake") {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "fake speech is not allowed in production",
        });
      }
    }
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

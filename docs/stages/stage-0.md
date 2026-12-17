# Stage 0: 프로젝트 기반

## 목표 (한 문장)

Bun 모노레포 위에 Next.js 앱, PostgreSQL 연결, 환경변수 검증, lint/typecheck/test 환경을 갖춘 "빈 프로젝트"를 만들어 1단계가 바로 기능 개발을 시작할 수 있게 한다.

## 범위 / 범위 밖

- 범위: 모노레포 구조, 루트 스크립트, Biome·Vitest·TypeScript 설정, `apps/web` + `/api/health`, `packages/db`(Drizzle + 첫 마이그레이션), `packages/shared`(env 검증), `docker-compose.yml`, `.env.example`, `.gitignore`
- 범위 밖: LLM 연동(`packages/llm`), 인증, UI 디자인, 배포, CI 파이프라인, Playwright(3단계), pgvector 확장 생성(6단계)

## 설계

### 디렉터리·파일 구조 (0단계 산출물)

```
jarvis-starter/
├─ package.json            # private, workspaces: ["apps/*","packages/*"], 루트 스크립트
├─ bun.lock                # 커밋한다
├─ biome.json
├─ tsconfig.base.json      # strict, noUncheckedIndexedAccess, moduleResolution: "bundler"
├─ vitest.config.ts        # test.projects 로 각 워크스페이스 묶음
├─ docker-compose.yml      # 서비스명 db, PostgreSQL 16
├─ .env.example            # 키 이름 + 로컬 전용 예시값만
├─ .gitignore
├─ apps/web/               # @jarvis/web
│  ├─ package.json, next.config.ts, tsconfig.json
│  └─ src/app/
│     ├─ page.tsx                     # "Jarvis" 텍스트만 있는 자리표시 페이지
│     └─ api/health/route.ts          # GET 핸들러
│        (+ route.test.ts)
├─ packages/db/            # @jarvis/db
│  ├─ package.json, drizzle.config.ts, tsconfig.json
│  ├─ src/schema.ts        # users 테이블
│  ├─ src/client.ts        # import "server-only"; db 인스턴스, pingDb()
│  ├─ src/ping.ts          # pingSql(sql, timeoutMs) 순수 함수 (+ ping.test.ts)
│  ├─ src/index.ts         # export * from schema, client
│  └─ migrations/          # drizzle-kit generate 결과 SQL (커밋한다)
└─ packages/shared/        # @jarvis/shared
   ├─ package.json, tsconfig.json
   ├─ src/env.schema.ts    # 순수 Zod 스키마 + parseEnv (server-only 없음 → 테스트 대상)
   ├─ src/env.ts           # import "server-only"; parseEnv(process.env) 결과 export
   ├─ src/env.test.ts
   └─ src/index.ts         # 클라이언트 안전한 것만 export (env 제외)
```

### 패키지 이름·참조 규칙

- 이름: `@jarvis/<폴더명>` (`@jarvis/web`, `@jarvis/db`, `@jarvis/shared`). 이후 단계도 동일 (`@jarvis/llm`, `@jarvis/tools`).
- 내부 의존성은 `"@jarvis/db": "workspace:*"`.
- 내부 패키지는 빌드 없이 TS 소스를 직접 export (`"exports": { ".": "./src/index.ts", "./env": "./src/env.ts" }`). `apps/web/next.config.ts`에 `transpilePackages: ["@jarvis/db","@jarvis/shared"]`.
- `@jarvis/shared/env.schema` 서브패스: 값 없이 순수 스키마·`parseEnv` 만 노출. `drizzle.config.ts` 처럼 server-only 를 쓸 수 없는 도구 설정에서만 사용.
- 서버 전용 모듈(`@jarvis/shared/env`, `@jarvis/db`)은 첫 줄에 `import "server-only"`. 패키지 `index.ts`에서 env를 재export하지 않는다(서브패스 `@jarvis/shared/env`로만 접근).

### 버전 고정 정책

- 모든 의존성은 **정확한 버전**으로 고정(`^`, `~` 금지). `bunfig.toml`에 `[install] exact = true`.
- `bun.lock` 커밋. 루트 `package.json`에 `"packageManager": "bun@<설치 버전>"`, `engines.node`(Next 실행용) 기록.
- 대상: Next.js(T4 시점 최신 stable 메이저), React(Next 요구 버전), Drizzle ORM + drizzle-kit(같은 릴리스 시기 짝), postgres(postgres.js), Zod, Biome, Vitest, TypeScript, server-only.
- 구현 후 실제 고정한 버전을 아래 표에 채워 기록한다(reviewer가 package.json과 대조).

| 패키지                                     | 고정 버전                                          |
| ------------------------------------------ | -------------------------------------------------- |
| bun / node | bun 1.4.4 / node ≥26.13.0 (T1) |
| next / react | next 16.5.2 / react·react-dom 19.3.1 (@types/react 19.3.4, @types/react-dom 19.3.0) (T4) |
| drizzle-orm / drizzle-kit / postgres | 0.45.4 / 0.31.11 / 4.3.0 (T3) |
| zod / @biomejs/biome / vitest / typescript | zod 4.6.7, server-only 0.0.1 (T2) / 2.6.11 / 5.1.2 / 7.0.2 (+ @types/node 26.6.12) |
| PostgreSQL 이미지                          | `pgvector/pgvector:pg16` (메이저 16 고정, Q3 결정) |

### 루트 스크립트 (`package.json`)

| 스크립트      | 동작                                                              |
| ------------- | ----------------------------------------------------------------- |
| `dev`         | `bun --filter @jarvis/web dev` (내부적으로 `next dev`, 포트 3000) |
| `build`       | `bun --filter @jarvis/web build`                                  |
| `lint`        | `biome check .` (에러 시 exit 1)                                  |
| `format`      | `biome format --write .`                                          |
| `typecheck`   | 각 워크스페이스 `tsc --noEmit`                                    |
| `test`        | `vitest run` (루트 config의 projects 전체)                        |
| `db:up` | `docker compose --env-file .env.local up -d --wait db` (healthy 까지 대기) |
| `db:generate` | `bun --filter @jarvis/db db:generate` → `drizzle-kit generate` |
| `db:migrate` | `bun --filter @jarvis/db db:migrate` → `drizzle-kit migrate` |

> **주의: `bun test` ≠ `bun run test`.** `bun test`는 Bun 내장 테스트 러너를 실행하므로 Vitest 설정을 쓰지 않는다. 이 프로젝트의 테스트 명령은 항상 **`bun run test`**. (CLAUDE.md 표기도 `bun run test`로 정정함 — Q1 결정)

### 핵심 인터페이스/타입

```ts
// packages/shared/src/env.schema.ts  (server-only 없음, 순수 함수)
// Zod 4 표기
export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }), // postgres:// 또는 postgresql://
});
export type ServerEnv = z.infer<typeof serverEnvSchema>;
export class EnvValidationError extends Error { readonly keys: readonly string[] } // 문제된 키 이름 목록
/** 실패 시 EnvValidationError throw. 메시지·keys 에는 "키 이름"만 포함, 값은 절대 포함하지 않는다. */
export function parseEnv(source: Record<string, string | undefined>): ServerEnv;

// packages/shared/src/env.ts
import "server-only";
export const env: ServerEnv; // = parseEnv(process.env), 모듈 로드 시 1회

// packages/db/src/schema.ts
export const users: PgTable; // id uuid PK default gen_random_uuid(), created_at timestamptz not null default now()

// packages/db/src/client.ts
import "server-only";
export const db: PostgresJsDatabase<typeof schema>;
/** SELECT 1. timeoutMs(기본 2000) 내 응답 없거나 에러면 false. throw 하지 않는다. */
export function pingDb(timeoutMs?: number): Promise<boolean>; // = pingSql(sql, timeoutMs)

// packages/db/src/ping.ts  (server-only 없음, 순수 함수 → 단위 테스트 대상)
/** 타임아웃 시 쿼리 cancel. 실패 사유는 onFailure 로 에러 코드/이름("timeout", "ECONNREFUSED" 등)만 전달. */
export function pingSql(sql: Sql, timeoutMs: number, onFailure?: (reason: string) => void): Promise<boolean>;

// apps/web/src/app/api/health/route.ts
export const dynamic = "force-dynamic"; // 캐시 금지
export type HealthResponse =
  | { status: "ok"; db: "ok" }          // HTTP 200
  | { status: "degraded"; db: "error" }; // HTTP 503
export async function GET(): Promise<Response>;
```

- 응답은 위 JSON 외 필드 없음. DB 에러 메시지·스택·연결 문자열은 응답에 넣지 않고 서버 로그에만(연결 문자열 제외) 남긴다.
- `Cache-Control: no-store` 헤더.

### 데이터 흐름

```
curl GET /api/health
 → route.ts GET()
 → pingDb(2000) ─ db(postgres.js, DATABASE_URL from env) ─ SELECT 1
 → true  → 200 {"status":"ok","db":"ok"}
 → false → 503 {"status":"degraded","db":"error"}
```

- 환경변수 로딩: 단일 루트 `.env.local`을 원본으로 사용(열린 질문 Q2). Next는 `apps/web` 기준으로만 `.env*`를 읽고 그 결과를 캐시하므로(`@next/env` 의 `loadEnvConfig` 재호출은 무시됨 — T4에서 확인), `next.config.ts`와 `drizzle.config.ts` 모두 `process.loadEnvFile(<루트>/.env.local)`로 루트 파일을 읽는다(기존 환경변수는 덮어쓰지 않음).
- env 검증 실패 시 서버 기동(또는 첫 import)에서 즉시 실패 → 잘못된 설정으로 조용히 동작하지 않게 한다.

### DB 스키마 변경

- 신규 `users` (`id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `created_at timestamptz NOT NULL DEFAULT now()`).
- 마이그레이션 SQL은 `drizzle-kit generate`로 생성해 `packages/db/migrations/`에 커밋. `db:migrate`는 이 SQL만 적용(`push` 사용 금지 — 이력 남기기 위함).
- 1단계 연결: `conversations.user_id → users.id` FK를 1단계에서 추가. 임시 단일 사용자 시드 방식은 1단계에서 결정(Q5).

### docker-compose.yml

- 서비스 `db`: `pgvector/pgvector:pg16` 이미지(PostgreSQL 16), 포트 `127.0.0.1:${JARVIS_DB_PORT:-5432}:5432`(루트 `.env.local` 의 `JARVIS_DB_PORT` 로 변경, Q4), 볼륨 `jarvis-pgdata`, healthcheck `pg_isready`.
- 계정/DB명/비밀번호는 로컬 전용값(`jarvis`/`jarvis`/`jarvis`), compose에서 `.env.local` 값이 아닌 고정 로컬값 사용. 이 값은 로컬 전용임을 주석으로 명시.

## 작업 분할 (각 작업은 반나절 이내)

- [x] **T1 모노레포 골격 + 도구** — 루트 `package.json`(workspaces, 스크립트), `bunfig.toml`, `tsconfig.base.json`, `biome.json`, `vitest.config.ts`, `.gitignore`, 빈 `packages/shared` 1개로 `bun run lint/typecheck/test` 동작 확인(샘플 테스트 1개).
- [x] **T2 shared env** — `env.schema.ts`, `env.ts`, `env.test.ts`, `.env.example`. 테스트: 정상 파싱 / `DATABASE_URL` 누락 시 throw / URL 형식 오류 시 throw / 에러 메시지에 값이 포함되지 않음.
- [x] **T3 db 패키지 + 로컬 DB** — `docker-compose.yml`, `packages/db`(schema, client, drizzle.config), 첫 마이그레이션 생성·커밋, `pingSql` 단위 테스트(닫힌 포트·응답 없는 TCP 서버에서 throw 없이 false, 타임아웃 준수 — 실제 DB 불필요). `client.ts` 는 server-only 라 순수 로직을 `ping.ts` 로 분리했다.
- [x] **T4 web 앱 + health** — `apps/web` Next.js(App Router, strict, `src/` 사용), `transpilePackages`, 루트 env 로딩, `/api/health`, `route.test.ts`(`pingDb`를 vi.mock 해 200/503 두 경우 검증).

## 완료 기준 (qa가 그대로 실행)

사전 조건: Docker 실행 중, 3000 포트와 `JARVIS_DB_PORT`(기본 5432) 포트 비어 있음, 깨끗한 클론. 5432 가 사용 중이면 `.env.local` 의 `JARVIS_DB_PORT` 와 `DATABASE_URL` 포트를 같은 값으로 바꾼다.

```
cp .env.example .env.local      # 예시값 그대로 로컬 DB에 접속 가능해야 함
bun install
bun run db:up                   # docker compose ps 에서 db 가 healthy 될 때까지 대기
bun run db:migrate
```

- [x] **AC1 헬스체크 정상**: 별도 터미널 `bun run dev` 후 `curl -s -w '\n%{http_code}' localhost:3000/api/health` → 본문 `{"status":"ok","db":"ok"}`, 상태코드 `200`.
- [x] **AC2 DB 장애 시**: `docker compose stop db` 후 같은 curl → 본문 `{"status":"degraded","db":"error"}`, 상태코드 `503`, 응답 시간 3초 이내(`-w '%{time_total}'`), 본문에 `postgres://`·비밀번호 문자열 없음. 확인 후 `docker compose start db`.
- [x] **AC3 lint**: `bun run lint` exit code 0, 출력에 error 0개.
- [x] **AC4 typecheck**: `bun run typecheck` exit code 0.
- [x] **AC5 test**: `bun run test` exit code 0, 최소 테스트 6개 통과(env 4 + health 2), env "필수 변수 누락 시 에러" 케이스 포함. (`bun test` 아님)
- [x] **AC6 마이그레이션**: `docker compose --env-file .env.local exec db psql -U jarvis -d jarvis -c '\d users'` 출력에 `id`(uuid), `created_at`(timestamp with time zone) 컬럼 존재. `bun run db:migrate` 재실행 시 exit 0(멱등).
- [x] **AC7 env 즉시 실패**: `DATABASE_URL= bun run dev` 실행 후 `curl localhost:3000/api/health` → 서버 로그에 `DATABASE_URL` 키 이름이 포함된 검증 에러, 200 응답 아님.
- [x] **AC8 빌드 + 번들 안전**: `bun run build` exit 0. `grep -r "DATABASE_URL\|postgres://" apps/web/.next/static` 결과 0줄.
- [x] **AC9 비밀값 관리**: `git check-ignore .env.local` exit 0. `git ls-files | grep -E '(^|/)\.env($|\.local)'` 결과 0줄. `.env.example`에는 키와 로컬 전용 예시값만(실제 API 키 없음).
- [x] **AC10 버전 고정**: 모든 워크스페이스 `package.json`의 의존성 버전에 `^`·`~` 없음(`grep -rE '"[\^~][0-9]' --include=package.json apps packages package.json` 0줄). `bun.lock` 존재.

## 리스크 / 안전 고려사항

- **Next.js + Bun 호환성**: `bun run dev`는 기본적으로 `next` 바이너리를 Node로 실행한다(`--bun` 플래그 미사용). 문제가 생겨도 패키지 관리는 Bun, 런타임은 Node로 유지. Node 버전은 `engines`에 고정.
- **`bun test` 혼동**: Bun 내장 러너가 Vitest 테스트를 실행하면 `vi.mock` 등이 동작하지 않아 거짓 실패/통과가 생긴다. 문서·스크립트·qa 모두 `bun run test` 사용.
- **server-only와 테스트**: `server-only`는 Vitest(Node 조건)에서 import 시 throw할 수 있다. 그래서 순수 로직(`env.schema.ts`)을 분리해 테스트하고, 필요하면 `vitest.config.ts`에서 `server-only`를 빈 모듈로 alias한다.
- **비밀값**: `.gitignore`에 `.env`, `.env*.local`, `.next/`, `node_modules/`, `*.log` 포함. env 검증 에러와 health 응답·로그에 값(특히 연결 문자열) 출력 금지. compose의 DB 비밀번호는 로컬 전용임을 명시하고 원격 DB에 재사용하지 않는다.
- **클라이언트 번들 유입**: `@jarvis/shared` 루트 export에 env를 넣지 않아 클라이언트 컴포넌트가 실수로 가져오지 못하게 한다(+ server-only 이중 방어). AC8로 검증.
- **빌드 시 env 필요**: `next build` 의 "Collecting page data" 단계가 `/api/health` 모듈을 평가하므로 `DATABASE_URL` 이 없으면 빌드가 `EnvValidationError` 로 실패한다(T4에서 확인). **2026-12-17 사용자 결정: 즉시 실패로 유지.** 배포 대상(Q8)과 상관없이 빌드 환경에도 `DATABASE_URL` 을 주입해야 한다.
- **Next 생성 파일**: `next-env.d.ts` 는 `.next/types` 를 참조해 클린 클론 typecheck 를 깨뜨리므로 gitignore. `apps/web/AGENTS.md` 는 `next dev` 가 재생성하는 파일이라 커밋해 트리를 깨끗하게 유지한다. 단 업그레이드 지시 블록은 Q7·프롬프트 인젝션 원칙과 맞지 않아 `experimental.agentUpgrade: false` 로 끄고, Next 문서 참고 안내(rules 블록)만 남긴다.
- **포트 충돌**: 로컬에 다른 PostgreSQL이 5432를 쓰면 compose 기동 실패. 사전 조건에 명시, 필요 시 Q4대로 포트 변경.
- **되돌리기 어려운 동작**: `docker compose down -v`는 로컬 DB 볼륨을 삭제한다. 스크립트에 넣지 않고, 문서에도 수동 실행 시 데이터 삭제 경고를 붙인다. 0단계에는 그 외 삭제·전송·결제·PC 조작 없음.

## 열린 질문

0단계 구현 전 결정 — **2026-12-17 사용자 승인: Q1~Q7 모두 추천안대로 확정**

- **Q1 테스트 명령 표기**: CLAUDE.md "자주 쓰는 명령"의 `bun test`를 `bun run test`로 고칠까? → 추천: 고친다(architect는 docs만 수정 가능하므로 메인 세션이 CLAUDE.md 수정). `typecheck`, `db:up`도 목록에 추가.
- **Q2 `.env.local` 위치**: 루트 1개 vs 앱/패키지별 → 추천: 루트 1개 + `loadEnvConfig`로 공유(중복·불일치 방지). → T4에서 `process.loadEnvFile` 로 변경(Next 의 env 캐시 때문).
- **Q3 DB 이미지**: `postgres:16-alpine` vs `pgvector/pgvector:pg16` → 추천: 지금부터 `pgvector/pgvector:pg16`(PostgreSQL 16 동일, 6단계에서 이미지·볼륨 교체 불필요). 확장 생성(`CREATE EXTENSION vector`)은 6단계에서.
- **Q4 로컬 DB 포트**: 5432 그대로 vs 충돌 회피용 5433 → 추천: 5432 기본, 충돌 시 `.env.local`의 `DATABASE_URL`과 compose 포트만 변경.
- **Q5 users 테이블 범위**: 0단계에서 `id, created_at`만 둘지 → 추천: 그렇다. 1단계에서 단일 사용자 시드(`db:seed`) 또는 고정 UUID 방식 결정.
- **Q6 DB 드라이버**: postgres.js vs node-postgres(`pg`) → 추천: postgres.js(Bun·Node 모두 동작, Drizzle 공식 지원, 설정 단순).
- **Q7 Next.js 메이저 버전**: 구현 시점 최신 stable로 고정할지 → 추천: 최신 stable 메이저의 최신 패치로 고정, 이후 업그레이드는 별도 작업으로만.

1단계 시작 전까지 결정

- **Q8 배포 대상**: Vercel / Cloudflare / VPS(Coolify) 중 선택. (서버리스 선택 시 DB 커넥션 풀링 방식이 달라지므로 1단계 `packages/db` client 설계에 영향)
- **Q9 LLM 공급자/모델 선택**: `packages/llm` 첫 어댑터 대상과 `.env.example`에 추가할 키 이름 결정.

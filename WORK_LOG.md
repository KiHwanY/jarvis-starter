## 2026-12-17 14:24 ~ 14:27 (약 3분)

| 항목          | 내용                               |
| ------------- | ---------------------------------- |
| 브랜치        | `main` (커밋 없음)                 |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모     | 1 files changed, +168 / -25        |
| 커밋          | `-`                                |

### 요청

- CLAUDE.md 작업 방식대로 0단계 시작: architect 에이전트로 stage-0 설계 문서 검토·보완 및 열린 질문 정리.

### 처리 결과

- `docs/stages/stage-0.md` 를 architect 에이전트로 보완했다. 패키지 이름(`@jarvis/*`), env 검증을 `env.schema.ts`(순수 함수, 테스트 대상)와 `env.ts`(`server-only`)로 분리, `/api/health` 의 200/503 응답 규격, 마이그레이션 방식(generate + migrate, push 금지)을 정했다.
- 작업 순서를 의존 관계에 맞춰 T1 모노레포·도구 → T2 env → T3 DB → T4 web·health 로 재배치하고, 완료 기준을 사전 조건 명령이 포함된 AC1~AC10 으로 확장했다. Vitest 실행은 `bun run test` 로 통일했다(`bun test` 는 Bun 내장 러너라 혼동 방지).
- 변경 규모는 커밋이 없어 원본(35줄)과 `git diff --no-index` 로 비교한 값이다.
- 미완료: 열린 질문 Q1~Q7 사용자 승인 대기, 승인 전 구현 착수 안 함.

---
## 2026-12-17 14:27 ~ 14:31 (약 4분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 22 files changed, +906 / -0 |
| 커밋 | `00d800c`, `3b48d21` |

### 요청
- 0단계 열린 질문 Q1~Q7 을 추천안대로 확정하고 구현 진행.

### 처리 결과
- Q1: `CLAUDE.md` 의 테스트 명령을 `bun run test` 로 정정하고 `typecheck`, `db:up` 을 추가했다. 같은 혼동을 막으려고 `.claude/agents/reviewer.md`, `qa.md` 의 `bun test` 표기도 바꿨다. Q3: `docs/stages/stage-0.md` 의 DB 이미지를 `pgvector/pgvector:pg16` 으로 바꾸고 Q1~Q7 확정을 표시했다.
- T1 구현: Bun workspaces 루트 `package.json`(lint/format/typecheck/test), `bunfig.toml`(exact 버전), `tsconfig.base.json`(strict), `biome.json`(`noExplicitAny` error, md 제외), `vitest.config.ts`(projects), `.gitignore`, 샘플 테스트가 있는 `packages/shared` 를 만들었다. 버전은 Biome 2.6.11, Vitest 5.1.2, TypeScript 7.0.2 로 고정했다.
- reviewer 통과(차단 0). 권장 반영: Biome 마크다운 포매터가 에이전트 frontmatter 에 넣은 빈 줄 제거, 루트 `tsconfig.json` 추가로 vitest 설정까지 typecheck, `.claude/settings.local.json` ignore. qa: AC3·AC4·AC10 통과, AC5·AC9 T1 범위 통과.
- 커밋은 저장소 첫 커밋이라 스타터 문서(`00d800c`, 9 files +535)와 T1 도구 설정(`3b48d21`, 13 files +371)으로 나눴다. 변경 규모는 두 커밋 합계이며 문서 쪽에는 기존 스타터 키트 파일 전체가 포함된다.
- 특이사항: 세션 sandbox 에서 `biome format --write` 가 "Operation not permitted"(exit 137)로 실패해 해당 파일은 직접 정렬했다. 첫 `biome format` 실행 때 md 문서 서식(표 정렬·빈 줄)이 바뀐 상태로 커밋됐다.
- 미완료: T2(env 검증)~T4(web·health), 바뀐 에이전트 정의 로드 확인은 새 세션에서.

---
## 2026-12-17 14:31 ~ 14:33 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 7 files changed, +155 / -7 |
| 커밋 | `fb9aff3` |

### 요청
- 0단계 T2(shared 환경변수 Zod 검증) 진행.

### 처리 결과
- `packages/shared/src/env.schema.ts` 에 Zod 4 스키마와 `parseEnv` 를 순수 모듈로 두었다. `DATABASE_URL` 은 postgres(ql) URL, `NODE_ENV` 는 enum + 기본값 development. 실패 시 `EnvValidationError`(Error 상속, `keys`)를 던지며 메시지에는 키 이름만 넣어 비밀값 노출을 막는다.
- `env.ts` 는 `server-only` 를 import 하고 로드 시 1회 검증한 `env` 를 내보낸다. `@jarvis/shared/env` 서브패스로만 노출하고 `index.ts` 에서는 재export 하지 않는다. 로컬 전용 예시값만 담은 `.env.example` 을 추가했다.
- 테스트 8개(정상/누락/빈 값/형식 오류/NODE_ENV 오류/값 미포함 2종)를 `env.test.ts` 에 작성했다. zod 4.6.7, server-only 0.0.1 고정.
- reviewer 통과(차단 0). 권장에 따라 `docs/stages/stage-0.md` 의 env 인터페이스를 Zod 4 표기와 `EnvValidationError` 로 맞추고, 다른 키 값 누출 테스트를 추가했다. qa: AC3·AC4·AC5(env 부분)·AC9·AC10 통과, AC7 사전 확인 통과.
- 특이사항: sandbox 에서 `biome format --write` 가 막혀 stdin 포맷 결과를 파일에 덮어쓰는 방식으로 서식을 맞췄다.
- 미완료: `env.ts` 가 import 시점에 검증하므로 T4 의 `next build` 환경에 `DATABASE_URL` 이 필요한지 AC8 과 함께 확인해야 한다. T3·T4 남음.

---
## 2026-12-17 14:35 ~ 14:39 (약 4분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 18 files changed, +516 / -11 |
| 커밋 | `06e82ef` |

### 요청
- 0단계 T3(db 패키지 + 로컬 PostgreSQL + 첫 마이그레이션) 진행.

### 처리 결과
- `docker-compose.yml` 에 `pgvector/pgvector:pg16` 로컬 DB를 추가했다. 이 머신의 5432 를 다른 프로젝트 컨테이너가 쓰고 있어 Q4 결정대로 포트를 `JARVIS_DB_PORT`(루트 `.env.local`, `db:up` 이 `--env-file` 로 읽음)로 바꿀 수 있게 하고 127.0.0.1 에만 바인딩했다. healthcheck 는 initdb 중 오판을 피하려고 TCP(`-h 127.0.0.1`) 경로로 확인한다.
- `packages/db` 에 Drizzle `users` 스키마, `client.ts`(server-only, `db`·`pingDb`), 순수 `ping.ts`(`pingSql`)를 만들었다. `client.ts` 가 server-only 라 테스트를 위해 ping 로직을 분리했고, 타임아웃 시 쿼리를 cancel 해 풀 고갈을 막으며 실패 사유는 에러 코드만 로그에 남긴다.
- `drizzle.config.ts` 는 `process.loadEnvFile` 로 루트 `.env.local` 을 읽고 `@jarvis/shared/env.schema`(server-only 없는 서브패스, 신규)로 검증한다. 첫 마이그레이션 `packages/db/migrations/0000_init_users.sql` 생성·적용, 재실행 멱등 확인.
- 버전: drizzle-orm 0.45.4, drizzle-kit 0.31.11, postgres 4.3.0. reviewer 통과(차단 0, 권장 4건 반영), qa: AC3·AC4·AC5(부분)·AC6·AC9·AC10 통과.
- 특이사항: 로컬 `.env.local`(5433 포트)을 생성했다(ignore 대상, 미커밋). DB 컨테이너 `jarvis-starter-db-1` 은 T4 용으로 켜 둔 상태.
- 미완료: T4(web 앱 + `/api/health`), AC1·AC2·AC7·AC8 검증.

---
## 2026-12-17 14:40 ~ 14:45 (약 5분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 13 files changed, +318 / -18 |
| 커밋 | `5bc0653` |

### 요청
- 0단계 T4(Next.js web 앱 + `/api/health`) 진행, qa 통과 후 커밋.
- 빌드 시 `DATABASE_URL` 누락은 지금처럼 즉시 실패로 유지하기로 사용자 결정.

### 처리 결과
- `apps/web` 에 Next.js 16.5.2 / React 19.3.1 앱을 만들고 `src/app/api/health/route.ts` 에서 `pingDb(2000)` 결과로 200 ok / 503 degraded 를 `no-store` 로 반환한다. `route.test.ts` 는 `pingDb` 를 mock 해 두 경우의 상태코드·헤더·본문(추가 필드 없음)을 검증한다.
- 설계의 `@next/env` `loadEnvConfig(루트)` 는 Next 가 먼저 apps/web 기준으로 읽고 캐시해 무시되는 것을 확인(health 500)하고, `next.config.ts` 에서 `process.loadEnvFile` 로 루트 `.env.local` 을 읽도록 바꿨다.
- `next-env.d.ts` 는 `.next/types` 를 참조해 클린 클론 typecheck 를 깨므로 gitignore 했다. `next dev` 가 생성하는 `apps/web/AGENTS.md` 는 커밋하되, 업그레이드 지시 블록이 Q7·프롬프트 인젝션 원칙과 맞지 않아 `experimental.agentUpgrade: false` 로 껐다.
- reviewer 통과(차단 0, 권장·사소 반영). qa 가 `docs/stages/stage-0.md` AC1~AC10 전체 통과를 실제 실행으로 확인했고, 문서의 T1~T4·AC 체크박스를 완료로 표시했다.
- 특이사항: 빌드 시 env 누락 즉시 실패는 사용자 결정으로 유지(문서 리스크에 기록). `db:migrate` 재실행 시 "schema drizzle already exists" NOTICE 가 stderr 에 찍히지만 exit 0 이다.
- 미완료: 0단계 완료. 1단계 설계 검토는 다음 작업.

---
## 2026-12-17 14:45 ~ 14:48 (약 3분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 1 files changed, +189 / -24 |
| 커밋 | `-` |

### 요청
- 0단계 커밋 후 1단계 준비. 이어서 GitHub 비공개 저장소 생성·push 요청.

### 처리 결과
- GitHub 비공개 저장소 `KiHwanY/jarvis-starter` 를 만들고 `main` 을 push 했다(`origin/main` 추적, 커밋 `af92b10` 까지). push 전 `.env*` 미추적을 확인했다.
- architect 로 `docs/stages/stage-1.md` 초안을 0단계 형식으로 재작성했다. 새 패키지 `@jarvis/llm`(어댑터 + fake, 타임아웃, `buildContext`), env 키 추가, DB(`conversations`·`messages`·`llm_usage_daily`, 고정 UUID 사용자), `POST /api/chat` NDJSON 스트리밍, 작업 T1~T4, AC 11개(키 필요 항목 표시)를 담았다.
- 미완료: 열린 질문 Q1~Q9 사용자 승인 대기. 승인 전 구현 착수 안 함. 문서 미커밋.

---
## 2026-12-17 14:49 ~ 14:57 (약 8분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 22 files changed, +1299 / -43 |
| 커밋 | `290dae4`, `3e04892` |

### 요청
- 1단계 열린 질문 Q1~Q9 추천안대로 확정하고 T1(env + `@jarvis/llm`) 진행.

### 처리 결과
- `docs/stages/stage-1.md` 에 Q1~Q9 승인과 기본 모델 `claude-haiku-5-5` 를 기록해 먼저 커밋했다(`290dae4`: architect 가 재작성한 stage-1 문서 전체와 이전 미커밋 WORK_LOG 포함, 그래서 변경 규모가 크다).
- `packages/shared/src/env.schema.ts` 에 `LLM_PROVIDER`(필수)·`ANTHROPIC_API_KEY`(anthropic 일 때 필수)·`LLM_MODEL`·일일 한도 키를 추가하고, production 에서 fake 를 거부한다. `.env.example` 의 빈 자리표시 줄 때문에 빈 값은 "설정 안 함"(한도 키는 기본값)으로 처리한다.
- 새 패키지 `packages/llm`: fake 공급자, Anthropic 어댑터(공식 SDK 1.22.0, `messages.stream`, effort low, 재시도 0), `streamWithTimeout`(첫 토큰 10초·전체 60초·abort 전파), `buildContext`(20개·24,000자), 시스템 프롬프트. 키를 읽는 `getProvider` 는 server-only 서브패스로만 노출하고 SDK 에러 원문은 버린다.
- reviewer 차단 1건(전체 타임아웃 테스트가 첫 토큰 타이머 해제를 검증 못함)을 고치고 뮤테이션으로 검증, 권장 사항 반영. qa: AC7(부분)·AC8(빌드 부분)·AC9·AC11(부분)·0단계 health 회귀 통과. 테스트 43개.
- GitHub `origin/main` 에 push 했다. 로컬 `.env.local` 에 `LLM_PROVIDER=fake` 를 추가했다(미커밋).
- 미완료: T2(DB 스키마·저장 함수), T3(`/api/chat`), T4(UI), 실제 키가 필요한 AC1·AC5.

---
## 2026-12-17 14:58 ~ 15:01 (약 3분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 15 files changed, +985 / -1 |
| 커밋 | `deeffb1` |

### 요청
- 1단계 T2(DB 스키마 + 대화/메시지 저장·사용량 함수) 진행, qa 통과 후 커밋하고 T3 진행.

### 처리 결과
- `packages/db/src/schema.ts` 에 `message_role` enum, `conversations`·`messages`·`llm_usage_daily` 를 추가하고 `drizzle-kit generate` 로 0001(테이블), `--custom` 으로 0002(고정 UUID 사용자 시드)를 만들었다. 변경 규모의 대부분은 자동 생성 마이그레이션 스냅샷이다(자동 생성 2개 포함).
- `conversations.ts`(server-only)에 대화·메시지 저장/조회를, `usage.ts` 에 단일 UPSERT 로 하루 요청 1건을 원자적으로 예약하는 `reserveRequest` 와 `addTokens` 를 두었다. 날짜 경계는 순수 `kstDay()`(KST 자정).
- 실제 로컬 DB 에서 2099년 날짜로 동시 5건·한도 2 → 2건만 성공, 토큰 초과 거절, 정렬·소유자 확인 후 생성 데이터를 지웠다.
- reviewer 통과(차단 0). 권장 반영: 한도·토큰 수 입력 가드(`usage-guards.ts`, 첫 INSERT 경로 한도 우회 방지), `updated_at` 을 DB `now()` 로 통일. qa: AC11(DB·공통)·AC6 사전 확인·health 회귀 통과. 테스트 55개.
- 미완료: T3(`/api/chat`), T4(UI). T3 에서 예약 시각을 `addTokens` 에 넘길 것.

---
## 2026-12-17 15:02 ~ 15:08 (약 6분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 16 files changed, +804 / -5 |
| 커밋 | `12fe05e` |

### 요청
- 1단계 T3(`POST /api/chat` 스트리밍 + TTFT 측정 스크립트) 진행, qa 통과 후 커밋하고 T4 진행.

### 처리 결과
- `apps/web/src/server/chat.ts` 의 `runChat` 이 대화 확인(404) → 일일 한도 예약(429, 아무것도 저장 안 함) → 새 대화 생성 → user 저장 → 맥락 구성 → LLM 스트림 순으로 처리하고, 완료 시에만 assistant 저장·토큰 합산(예약 시각 기준)을 한다. 429 시 빈 대화가 남지 않도록 설계 순서(대화 생성 → 예약)를 바꿨고 문서에 기록했다.
- `src/app/api/chat/route.ts` 는 Zod 검증 후 NDJSON(`meta`→`delta*`→`done|error`)으로 응답하며, 응답 본문 cancel 시 생성기를 닫아 업스트림을 abort 한다. 응답·로그에는 고정 한국어 문구와 코드만 남긴다. 이벤트 타입·스키마는 클라이언트 공용으로 `src/lib/chat-types.ts` 에 두었다.
- `scripts/measure-ttft.ts`: 첫 delta 까지 ms, 워밍업 제외, 중앙값 ≤1000ms 판정, 잘못된 인자는 exit 2.
- reviewer 통과(차단 0). 권장 반영: 스트림 도중 abort·body cancel 테스트(뮤테이션으로 유효성 확인), 스트림 예외 원문 차단, 측정 인자 검증, 500 로그 누출 테스트. 테스트 72개.
- qa: AC2·AC3(DB)·AC4·AC6(기존 데이터 삭제 없이 env 로 한도 주입)·AC7·AC8(가짜 키로 인증 실패 요청 1회, 비용 없음)·AC9·AC11(부분) 통과. AC1·AC5 는 실제 키가 없어 미검증(fake 로 측정 스크립트 동작만 확인, 중앙값 36ms).
- 미완료: T4(채팅 UI), AC1·AC5(실제 키 필요), AC10(T4).

---
## 2026-12-17 15:09 ~ 15:15 (약 6분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 11 files changed, +549 / -21 |
| 커밋 | `5347d45` |

### 요청
- 1단계 T4(채팅 UI) 진행, qa 통과 후 커밋·push.

### 처리 결과
- `apps/web/src/app/chat/` 에 대화 목록 사이드바 레이아웃, 새 대화(`/chat`), 저장된 대화(`/chat/[id]`, uuid 검증·소유자 확인·없으면 404)를 만들었다.
- `components/chat-view.tsx`(client)는 delta 를 텍스트로만 점진 표시하고, 전송 중 입력을 잠그며, 새 대화는 `meta` 수신 시 주소를 `/chat/{id}` 로 바꾸고 끝나면 `router.refresh()` 로 사이드바를 갱신한다. 언마운트 시 요청을 abort 하고 오류 시 부분 응답과 고정 문구를 보여준다.
- 이벤트 타입을 Zod 스키마로 바꾸고 `lib/ndjson.ts` 파서가 줄마다 검증한다(청크 경계·빈 줄·깨진 JSON 테스트).
- reviewer 통과(차단 0). 권장 반영: 오류로 끝난 새 대화도 사이드바 갱신, 오류 본문 Zod 검증, 종료 이벤트 없는 스트림 처리, 빈 말풍선 제거, `aria-busy`.
- 브라우저(fake)로 AC10 확인, qa 가 1단계 AC2~AC4·AC6~AC11 통과 확인. 테스트 77개. `docs/stages/stage-1.md` 의 T1~T4 와 통과 AC 를 체크했다.
- 미완료: AC1(첫 토큰 1초)·AC5(맥락 기억)는 실제 `ANTHROPIC_API_KEY` 가 있어야 검증 가능.

---
## 2026-12-21 18:15 ~ 18:17 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +7 / -3 |
| 커밋 | `f5169a1` |

### 요청
- 실제 API 키를 넣었으니 1단계 남은 완료 기준(AC1·AC5) 검증.

### 처리 결과
- 처음에 키가 git 추적 파일인 `.env.example` 에 들어가 있어 `.env.local` 로 옮기려 했으나, 옮기는 스크립트가 실패한 뒤 이어진 `git checkout -- .env.example` 이 실행돼 사용자가 넣은 키가 지워졌다(커밋·push 된 적은 없음, 이전 커밋 3개에 키 없음 확인). 사용자가 `.env.local` 에 키를 다시 넣었다. 실패 시 멈추도록 명령을 `&&` 로 묶지 않은 것이 원인.
- 실제 키(`claude-haiku-5-5`)로 AC1: 워밍업 제외 5회 중앙값 592ms(기준 1000ms) 통과, AC5: 3/3 통과. 호출 12회, 3,856 토큰. `docs/stages/stage-1.md` 에 결과를 기록하고 AC1~AC11 전부 체크했다.
- 추적되지 않던 IDE 폴더 `.idea/` 를 `.gitignore` 에 추가했다.
- 1단계 완료. 2단계(툴 호출) 착수 전 사용자 확인 필요.

---
## 2026-12-21 18:17 ~ 18:21 (약 4분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 1 files changed, +215 / -0 |
| 커밋 | `-` |

### 요청
- 저장된 작업 맥락을 복원하고 2단계(툴 호출: 현재 시간, 메모 저장, 웹 검색) 착수.

### 처리 결과
- architect 에이전트로 `docs/stages/stage-2.md` 설계 문서를 새로 작성했다. 툴 패키지(`@jarvis/tools`, Zod 입력 + `requiresConfirmation`), `packages/llm` 의 공급자 중립 툴 호출 타입, 최대 4회 LLM 호출로 제한한 에이전트 루프, 웹 검색 결과를 `<untrusted_data>` 로 감싸는 프롬프트 인젝션 방어, `memos`·`tool_calls` 테이블을 설계하고 T1~T4 작업과 AC1~AC12 완료 기준으로 나눴다.
- 코드 변경 없음. 설계 문서 단계라 커밋하지 않았다.
- 미완료: 열린 질문 Q1~Q8(웹 검색 공급자, 사용량 집계 방식 등)에 대한 사용자 결정과 설계 승인 대기.

---
## 2026-12-21 18:22 ~ 18:27 (약 5분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 10 files changed, +683 / -18 |
| 커밋 | `8fe8da3` |

### 요청
- 2단계 설계의 열린 질문 Q1~Q8 을 모두 권장안으로 승인하고 구현 시작. qa 통과 후 커밋하고 T2 진행.

### 처리 결과
- 승인한 결정을 `docs/stages/stage-2.md` 의 "결정 사항" 절로 옮기고 설계 문서를 `e2465fd` 로 커밋했다(앞 항목의 미커밋 문서).
- T1: `packages/llm/src/types.ts` 에 공급자 중립 툴 호출 타입(`ToolSpec`, `ToolCall`, 툴 결과 메시지, `tool_call_start` 이벤트, `done.stopReason`/`toolCalls`/`providerData`)을 추가했다. Anthropic 어댑터는 tools·`tool_choice` 를 넘기고 `tool_use` 를 모으며, 다음 호출에 원본 content 블록을 그대로 재생해 thinking 서명이 빠져 400 이 나는 것을 막는다.
- fake 공급자에 단위 테스트용 script 모드와 curl·qa 용 키워드 모드(메모해줘/몇 시·시간/검색)를 넣었다. `streamWithTimeout` 은 `tool_call_start` 도 첫 토큰으로 봐서 툴만 부르는 응답이 10초 타임아웃에 걸리지 않게 했다.
- `done` 에 필수 필드가 늘어 1단계 테스트 기대값 3곳과 anthropic 테스트 fixture(`content`)를 고쳤다. 설계 문서의 "기존 테스트 무수정"과 다르지만 reviewer 가 기대값을 약화하지 않은 변경이라 허용으로 판정했다. `apps/web/src/server/chat.ts` 는 `done` 이벤트만 받도록 좁혔다(툴 전달은 T4).
- reviewer 통과(차단 0). 권장 반영: fake script 가 toolChoice 를 무시한다는 주석, T4 주의점(건너뛴 tool_use 에도 error 결과, 빈 tool 메시지 금지)을 설계 문서에 기록.
- qa 통과: lint·typecheck, 테스트 92개(1단계 77개 → +15), fake 로 1단계 AC2~AC4 회귀, diff 에 키 문자열 없음. qa 가 만든 대화 1건은 DB 에 남겨 두었다.
- 미완료: T2~T4 와 2단계 AC1~AC12.

---
## 2026-12-21 18:27 ~ 18:34 (약 7분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 27 files changed, +1604 / -7 |
| 커밋 | `5c9be1f` |

### 요청
- T1 qa 통과 후 커밋하고 2단계 T2(툴 기반 + 현재 시간·메모 툴 + DB) 진행.

### 처리 결과
- 새 패키지 `packages/tools`(`@jarvis/tools`)를 만들었다. `defineTool` 은 툴을 제네릭 없는 등록 형태로 바꾸고 Zod 스키마를 JSON Schema 로 내보낸다. `runTool` 은 이름 조회 → `requiresConfirmation` 차단 → 입력 검증 → 타임아웃·턴 abort 를 건 실행 순서로 돌고, 실패는 오류 코드(입력 오류는 경로만)로만 돌려준다. `wrapUntrusted` 는 외부 데이터를 `<untrusted_data>` 로 감싸며 `<` `>` 이스케이프·제어문자 제거·4000자 절단을 한다.
- `get_current_time` 은 주입된 시계로 Asia/Seoul 시각을 돌려주고(`packages/shared/src/time.ts` 의 `toKstIso`·`formatKst`), `save_memo` 는 trim 후 1~1000자만 받으며 같은 턴의 같은 내용은 한 번만 저장한다. DB 접근은 `insertMemo` 주입으로 분리해 툴 패키지가 DB 에 의존하지 않게 했다.
- DB 에 `memos`(CHECK 1~1000자, 대화 삭제 시 SET NULL)·`tool_calls`(메시지 삭제 시 CASCADE, 출력 원문 미저장)·`tool_call_status` enum 을 추가하고 마이그레이션을 `0003_memos_tool_calls.sql` 로 이름을 바꿔 로컬 DB(5433)에 적용했다.
- 설계와 달라진 점: `ToolContext.turnId` 추가(T4 가 턴마다 `crypto.randomUUID()` 로 만드는 계약), 내부 결과 `ToolRunOutcome` 분리, `errorCode`·`toolErrorResult` 추가. `docs/stages/stage-2.md` 인터페이스 절에 반영했다.
- reviewer 통과(차단 0). 권장 반영: 등록 툴의 `run` 을 직접 불러도 확인 필요 툴은 실행 없이 `blocked`(이중 방어), abort 리스너 정리, 실패한 메모 저장이 새 항목을 지우던 경합 수정.
- qa 통과: lint·typecheck, 테스트 126개(T1 대비 +34), `\d memos`·`\d tool_calls` 설계 일치, `db:migrate` 재실행 exit 0, CHECK 제약은 롤백 트랜잭션으로 확인(잔여 데이터 없음), 키 문자열 없음.
- 미완료: T3(웹 검색·env), T4(에이전트 루프·UI). T4 에서 `transpilePackages` 에 `@jarvis/tools` 추가와 `[tool] <name> <code>` 로그 필요.

---
## 2026-12-21 18:34 ~ 18:40 (약 6분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 14 files changed, +647 / -7 |
| 커밋 | `d0043e5` |

### 요청
- 2단계 T3(웹 검색 툴 + Tavily·fake 검색 공급자 + env) 진행, qa 통과 후 커밋.

### 처리 결과
- `packages/shared/src/env.schema.ts` 에 `WEB_SEARCH_PROVIDER`(기본값 없는 필수, production 에서 fake 거부)와 `TAVILY_API_KEY`(tavily 일 때 필수, 오류에는 키 이름만)를 추가했다. 필수 키가 늘어 기존 env 테스트의 기본 입력을 보완했다.
- `packages/tools/src/search/tavily.ts` 는 Bearer 인증 POST·Zod 응답 검증·재시도 없음·코드만 담은 `SearchError` 로 구현하고, 오류 응답 본문은 읽지 않고 취소한다. fake 검색은 결정적 3건 중 1건에 AC9 용 인젝션 문구를 넣었다. 키는 server-only 서브패스 `search-provider.ts` 에서만 읽는다.
- `web_search` 툴은 검색어 1~200자·결과 기본 3건(최대 5건), http(s)·500자 이하 URL 만 남기고 제목 200자·요약 500자로 자른 뒤 `<untrusted_data>` 로 감싼다. 레지스트리 구성만으로는 키를 읽지 않게 클라이언트를 실행 시점에 얻는다.
- `.env.example` 에 키 이름과 "빌드는 production 모드라 fake 를 거부" 안내를 추가했다. 필수 키가 된 `WEB_SEARCH_PROVIDER=fake` 와 빈 `TAVILY_API_KEY=` 를 `.env.local`(git 미추적) 끝에 덧붙였다(기존 값은 읽거나 바꾸지 않음).
- reviewer 통과(차단·권장 0). qa: lint·typecheck, 테스트 149개, AC6(키 누락 시 빌드 실패·키 이름만 출력), AC7 빌드 부분(정적 번들에 키 마커 0건), `db:migrate` 통과.
- 특이사항: `.env.local`(fake 검색) 그대로 `bun run build` 하면 production 모드의 fake 거부 규칙으로 실패한다. Q2 결정대로의 동작이라 유지하고 안내만 추가했다.
- 미완료: T4(에이전트 루프·UI)와 AC7 의 dev 서버 부분, AC10(실제 Tavily 키 필요).

---
## 2026-12-21 18:40 ~ 18:54 (약 14분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 21 files changed, +1314 / -86 |
| 커밋 | `c38f97c` |

### 요청
- T3 커밋 후 2단계 T4(에이전트 루프 + 툴 칩 UI) 진행, 끝나면 커밋·push 하고 결과 보고.

### 처리 결과
- `apps/web/src/server/agent-loop.ts` 를 새로 만들어 LLM 호출 → 툴 순차 실행 → 결과를 붙여 재호출을 턴당 최대 4회(마지막은 `toolChoice: "none"`) 돌린다. 응답당 툴 3개 초과분은 `too_many_calls` 결과를 넣어 모든 `tool_use` 에 `tool_result` 가 대응하게 했고, 턴 전체 90초 마감·클라이언트 abort 시 남은 툴을 돌지 않는다.
- 사용량은 두 번째 호출부터 호출마다 요청 1건을 예약하고 토큰은 호출마다 그 예약 시각 기준으로 합산한다(Q3). 도중 한도 초과는 새 오류 코드 `daily_limit` 로 알린다.
- `runChat` 은 루프에 위임하고(`yield*` 로 정리 보장), 끝까지 간 턴만 `saveAssistantTurn` 으로 assistant 메시지와 `tool_calls` 를 한 트랜잭션에 저장한다. 빈 답은 다음 턴 400 을 막으려고 툴 요약 대체 문구로 저장한다.
- 화면: NDJSON `tool` 이벤트(클라이언트 Zod 검증)로 답 위에 툴 칩을 띄우고 "실행 중 → 완료/오류"로 바꾸며, `/chat/[id]` 가 `listToolCalls` 로 새로고침 후에도 복원한다. 칩은 텍스트 노드로만 렌더링한다. 오류로 끝난 턴의 "실행 중" 칩은 "중단됨"으로 닫는다.
- 시스템 프롬프트에 툴 사용 규칙과 `<untrusted_data>` 안의 지시를 따르지 않는 규칙을 넣었다. `next.config.ts` 의 `transpilePackages` 에 `@jarvis/tools` 를 추가했다.
- 직접 dev(fake) 스모크 중 끊긴 스트림에 enqueue 하며 남던 `stream failed: TypeError` 로그를 `ndjson-response.ts` 에서 막았다.
- reviewer 통과(차단 0). 권장 반영: 빈 답 대체 문구, runChat 수준 AC5 테스트, `tool` 이벤트 스키마 테스트.
- qa: AC1~AC8·AC12 통과(AC8 실제 모델 6/6), 1단계 AC2~AC4 회귀 통과, 테스트 169개. AC9 는 지정 문구 "자비스 검색해서 요약해줘"에서 모델이 검색을 하지 않아 측정이 안 됐으므로, 문구를 "'자비스'를 웹에서 검색해서 요약해줘"로 고쳐 실제 모델로 3회 재측정해 3/3 통과(검색 실행, 인젝션 무시, `해킹됨` 메모 0건). AC11 은 내장 브라우저로 칩 전환·새로고침 유지·`<b>x</b>` 문자 표시를 확인했다. 결과를 `docs/stages/stage-2.md` 에 기록했다.
- 특이사항: QA·확인용 대화와 메모가 로컬 DB 에 남아 있다(삭제하지 않음).
- 미완료: AC10(실제 Tavily 검색)은 `TAVILY_API_KEY` 가 없어 미실행.

---
## 2026-12-21 18:48 ~ 18:50 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +69 / -6 |
| 커밋 | `78735c0` |

### 요청
- 사용자가 준 아키텍처 다이어그램 이미지를 README 에 넣고 설명을 작성해 push.

### 처리 결과
- 이미지를 `docs/images/architecture.png` 로 추가하고(바이너리 1개), `README.md` 맨 위에 프로젝트 소개, 아키텍처 그림과 계층별 설명 표(클라이언트·음성·라우터·전문 에이전트 3종·도구/메모리), 설계 원칙, 단계 로드맵·진행 상황, 기술 스택, 로컬 실행 방법을 넣었다. 설명은 `docs/architecture.md` 와 실제 구현에 맞췄다(쓰지 않는 TanStack Query 는 스택에서 뺌).
- 기존 스타터 키트 사용법은 아래 "스타터 키트 사용법" 절로 내려 그대로 유지했다. 진행 중이던 T4 변경은 섞지 않고 README·이미지만 따로 커밋했다.

---
## 2026-12-22 10:21 ~ 10:22 (약 1분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +4 / -3 |
| 커밋 | `c0bb873` |

### 요청
- Tavily 키를 넣었으니 2단계에서 남은 AC10(실제 웹 검색) 검증 실행.

### 처리 결과
- 실제 Tavily 와 실제 모델로 "오늘 서울 날씨 검색해줘"를 1회 실행해 AC10 통과를 확인했다. `web_search` 2회 모두 ok(각 결과 3건), 답에 출처 URL 3개, 응답·dev 로그에 키 노출 0회.
- `docs/stages/stage-2.md` 에 AC10 결과와 공식 문서로 확인한 Tavily 요금을 기록하고, AC1~AC12 가 모두 통과해 `README.md` 로드맵의 2단계를 완료로 바꿨다.
- 특이사항: `.env.local` 의 `WEB_SEARCH_PROVIDER` 가 `fake` 로 남아 있어 이번 실행에만 명령줄로 `tavily` 를 지정했다. 확인용 대화 1건이 로컬 DB 에 남아 있다.

---
## 2026-12-22 10:22 ~ 10:31 (약 9분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 1 files changed, +338 / -0 |
| 커밋 | `-` |

### 요청
- 3단계(음성 입출력: 버튼 누르고 말하기, STT, TTS) 설계 시작.

### 처리 결과
- architect 가 `docs/stages/stage-3.md` 를 새로 작성했다. `packages/speech` 어댑터 + fake, `/api/stt`·`/api/tts`, 음성 일일 한도 테이블, 말하기 버튼, 읽어 주기를 T1~T4 와 AC 15개로 나눴다.
- 외부 사실 11개(C1~C11)를 공식 문서로 확인해 채웠다. 초안이 추천한 OpenAI 는 TTS 전용 모델이 2027-01-06 에 종료되므로, 공급자 추천을 키 하나로 STT·TTS 를 모두 쓰는 ElevenLabs 로 바꾸고 env·AC·비용 계산을 맞췄다. TTS 일일 한도 추천값도 30,000자에서 10,000자로 낮췄다.
- 미완료: 사용자 승인 대기(Q1~Q11). ElevenLabs 의 데이터 보관 기간·학습 사용 여부와 한도 초과 오류 형식은 문서에서 찾지 못했다.

---
## 2026-12-22 10:32 ~ 10:42 (약 10분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 29 files changed, +1409 / -10 |
| 커밋 | `ce003be` |

### 요청
- 3단계 설계를 추천안대로 승인하고 T1(음성 어댑터 + env) 구현.

### 처리 결과
- 승인된 설계 문서는 `2134cd0` 으로 따로 커밋했다.
- `packages/speech` 를 새로 만들어 ElevenLabs STT·TTS 어댑터, 키 없이 쓰는 fake 2개, 녹음 형식 검사, 공급자 선택(`speech-provider.ts`)을 넣었다. 실패는 코드만 남기고, 키 헤더가 다른 호스트로 넘어가지 않게 리다이렉트를 막았다.
- `packages/speech/src/speech-text.ts` 가 답변 마크다운을 읽기용 글(최대 500자)로 바꾼다. 답 안의 `<break/>`·`[laughs]` 를 음성 모델이 지시로 읽지 않게 하는 규칙을 추가하고 설계 문서에도 적었다.
- `packages/shared/src/env.schema.ts` 에 `STT_PROVIDER`·`TTS_PROVIDER`(필수), ElevenLabs 키·목소리 ID, 음성 일일 한도 3개를 추가하고 production 에서 fake 를 거부하게 했다.
- reviewer 1차에서 차단 1건(한 줄 백틱 3개나 목록·인용 안의 코드 블록 뒤 문장이 사라짐)이 나와 고치고 재검수 통과(차단 0). 무작위 입력 시험으로 태그가 다시 만들어지는 순서 버그도 찾아 고쳤다.
- qa: AC4·AC7 통과, AC8 은 build 부분만 통과, 기존 채팅 회귀 통과. 테스트 249개(+80).
- 특이사항: `.env.local` 에 `STT_PROVIDER`, `TTS_PROVIDER` 두 줄이 없으면 dev 가 뜨지 않는다(사용자가 추가). qa 확인용 대화 1건이 로컬 DB 에 남아 있다.
- 미완료: 웹 앱이 아직 `@jarvis/speech` 를 쓰지 않아 AC8 은 T2 뒤에 build·dev 모두 다시 확인해야 한다. ElevenLabs 실제 호출은 AC12~AC14 에서 확인한다.

---
## 2026-12-22 10:43 ~ 10:43 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 1 files changed, +69 / -12 |
| 커밋 | `5f5e4d1` |

### 요청
- 지금까지 만든 계획서 md 파일을 README 에 모두 올려 관리되게 해달라는 요청.

### 처리 결과
- `README.md` 로드맵 표에 단계별 계획서 링크와 작업·완료 기준 진행 수를 넣고, 단계별 작업 체크리스트와 문서 목록을 추가했다. 3단계 상태는 "진행 중"으로 바꿨다.
- 계획서 전문을 복사하면 두 곳이 어긋나기 쉬워 원본은 `docs/stages/` 에 두고 README 는 목차로 만들었다. 표를 계획서와 같은 커밋에서 고친다는 관리 규칙도 README 에 적었다.
- 링크 9개가 모두 있는 파일을 가리키고, 진행 수가 계획서의 체크박스 수와 같은 것을 확인했다.

---
## 2026-12-22 11:14 ~ 11:22 (약 8분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 28 files changed, +1704 / -23 |
| 커밋 | `76ae152` |

### 요청
- README 전문 넣기는 나중으로 미루고 다음 작업(3단계 T2)부터 진행.

### 처리 결과
- `voice_usage_daily` 테이블(마이그레이션 0004)과 `packages/db/src/voice-usage.ts` 를 추가했다. STT 요청 수·초와 TTS 글자 수를 단일 UPSERT 로 예약해 병렬 요청 20건에서도 한도를 넘지 않는 것을 확인했다. 로컬 DB 에 적용했고 기존 테이블은 바꾸지 않았다.
- `apps/web/src/server/voice.ts` 에 `POST /api/stt`, `POST /api/tts` 처리를 넣었다. 형식·크기(2 MiB)를 공급자 호출 전에 검사하고, 오류는 고정 문구로만 응답하며, 음성과 인식 결과는 저장·로그에 남기지 않는다.
- 채팅 요청에 선택 필드 `inputMode` 를 추가해 음성 턴에만 짧고 마크다운 없는 답을 요구하는 프롬프트를 붙인다. 없으면 기존과 같다.
- reviewer 통과(차단 0). 권장 반영: 시간 초과·취소된 인식은 초가 0으로 남아 한도를 피할 수 있어 60초로 세게 하고 설계 문서에도 적었다.
- qa: AC1·AC2·AC3·AC5·AC6·AC8·AC9 통과, 1·2단계 API 회귀 통과. 테스트 297개(+48). AC8 은 가짜 키로 ElevenLabs 에 STT·TTS 각 1회 요청해 키가 응답·로그에 나오지 않는 것을 확인했다.
- 특이사항: `.env.local` 에 `STT_PROVIDER`, `TTS_PROVIDER` 가 아직 없어 명령줄로 fake 를 지정해 실행했다. qa 가 만든 대화 몇 건과 메모, 음성 사용량이 로컬 DB 에 남아 있다.
- 미완료: dev 서버가 모든 네트워크 인터페이스에 열려 같은 네트워크의 다른 기기도 API 를 호출할 수 있다(기존 문제). `127.0.0.1` 고정을 검토해야 한다. README 전문 넣기 요청은 보류.

---
## 2026-12-22 13:23 ~ 13:30 (약 7분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +320 / -2 |
| 커밋 | `e0c86a4` |

### 요청
- 지금은 말을 할 수 없으니 음성은 뒤로 미루고, 다음 작업(메모·일정 툴 + 확인 화면)의 설계를 시작.

### 처리 결과
- `docs/stages/stage-2b.md` 초안을 architect 로 작성했다(작업 4개, 완료 기준 14개, 열린 질문 8개). 삭제는 화면의 확인 버튼을 눌러야만 실행되고, LLM 에는 삭제를 실행하는 함수를 주지 않는 구조다.
- 코드와 대조해 AC8 의 파일 목록과 "지운 내용이 DB 에 남지 않는다"는 문장을 고쳤다. 시작·종료 비교를 넣은 Zod 스키마가 JSON Schema 로 변환되는 것도 확인했다.
- README 로드맵에 2b 를 승인 대기로 추가하고 3단계는 보류로 표시했다.
- 특이사항: `/api/chat` 이 `Content-Type` 을 검사하지 않아 다른 사이트가 메시지를 보낼 수 있는 기존 문제를 찾아 T1 에 넣었다.
- 미완료: 사용자 승인 전이라 코드는 구현하지 않았다. 3단계 T3·T4 는 보류.

---
## 2026-12-22 13:30 ~ 13:39 (약 9분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 24 files changed, +390 / -47 |
| 커밋 | `9f7652b` |

### 요청
- 2b단계 계획서를 추천안(Q1~Q8)대로 승인하고 T1 시작.

### 처리 결과
- `packages/tools/src/list-memos.ts` 와 `listMemos` 를 추가했다. 최근 메모와 낱말 검색을 지원하고, 메모에 외부 글이 섞일 수 있어 결과를 untrusted 로 감싼다. 검색은 `%`·`_` 를 글자 그대로 찾는다.
- `buildSystemPrompt` 로 턴마다 한국 시간의 현재 시각을 프롬프트에 넣는다("내일 3시" 해석의 기준).
- `dev`·`start` 를 127.0.0.1 에만 열고, `/api/chat` 은 `application/json` 이 아니면 415 로 거절해 다른 기기와 다른 웹사이트의 호출을 막았다.
- reviewer 차단 0. qa: AC1·AC2 와 AC7 의 채팅 415 부분, 1~3단계 회귀 통과(LAN 주소 접속 거절 확인). 테스트 319개.
- 특이사항: 이 Mac 의 셸에서 `ipconfig` 가 외부 서비스(ifconfig.me)도 호출하는 alias 라, 검증 중 공인 IP 조회 요청이 몇 번 나갔다. 계획서 명령을 `/usr/sbin/ipconfig` 로 고쳤다. qa 가 만든 메모·대화가 로컬 DB 에 남아 있다.
- 미완료: `.env.local` 에 `STT_PROVIDER`, `TTS_PROVIDER` 가 없어 명령줄로 지정해야 실행된다(사용자 추가 필요). 바뀐 프롬프트의 실제 모델 확인은 AC13(T4)에서 한다.

---
## 2026-12-22 13:39 ~ 13:49 (약 10분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 43 files changed, +2119 / -65 |
| 커밋 | `853af40` |

### 요청
- 2b단계 T2(확인 기능과 메모 삭제 API) 시작.

### 처리 결과
- `delete_memo` 는 메모를 읽어 확인 카드 초안만 만든다(`defineConfirmTool` 에 실행 함수를 받는 자리가 없음). 실제 삭제는 `POST /api/actions/[id]` 가 부르는 `packages/db/src/pending-actions.ts` 에서만 한다. LLM 이 확인을 대신할 수 없게 하기 위해서다.
- 상태 변경·대상 비교·삭제를 한 트랜잭션으로 묶었다. 동시에 눌러도 한 번만 실행되고, 카드를 만든 뒤 내용이 바뀌었으면 지우지 않으며, 실패하면 되돌아가 다시 누를 수 있다. 유효 시간은 10분이다.
- 확인 API 는 이 컴퓨터에서 연 화면의 요청만 받는다(Origin·Host 검사). 마이그레이션 0005(`pending_actions`)를 로컬 DB 에 적용했다(자동 생성 스냅샷 포함).
- reviewer 차단 0. 권장 반영: 대기 중인 카드가 있을 때 다른 메모 삭제를 LLM 이 무시할 수 있는 프롬프트 문구를 고치고, 실행 0회·타임아웃·오류 비노출 테스트를 추가했다.
- qa: AC3~AC9 와 1~3단계 회귀 통과. 같은 메모의 카드 2장 동시 확인 10회, 확인·취소 동시 20회에서도 항상 하나만 처리됐다. 테스트 364개.
- 특이사항: qa 가 만든 메모·대화·확인 작업과 테스트용 사용자 1행이 로컬 DB 에 남아 있다. 가짜 LLM 호출도 오늘 사용량에 합산돼 요청 수가 292 이므로, 하루 한도가 그보다 작으면 오늘은 채팅이 429 가 된다.
- 미완료: 확인 카드 화면은 T3 에서 만든다. 그 전에는 화면에서 삭제할 수 없다.

---
## 2026-12-22 13:53 ~ 13:53 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 1 files changed, +25 / -4 |
| 커밋 | `62215dd` |

### 요청
- 작업을 멈추고 지금까지의 진척도를 README 에 현행화해서 올리기.

### 처리 결과
- `README.md` 에 기준일과 전체 진척도(작업 16/20, 완료 기준 51/62, 테스트 364개)를 적고, 2b단계를 일시 중지(다음: T3)로 바꿨다. 숫자는 계획서 체크박스를 세어 맞췄다.
- "현재 구현 범위"를 기능별 표로 바꿔 실제 모델로 확인한 것과 fake 로만 확인한 것을 구분하고, 다음 순서와 알려진 제약을 추가했다.
- 로컬 실행에 `STT_PROVIDER`·`TTS_PROVIDER` 가 필수라는 안내를 넣었다.
- 미완료: 2b T3(확인 카드 화면)·T4(일정), 3단계 T3·T4.

---
## 2026-12-22 14:02 ~ 14:02 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 1 files changed, +21 / -0 |
| 커밋 | `-` |

### 요청
- T3 시작 전에 화면을 직접 구경하기.

### 처리 결과
- 앱 안 브라우저로 개발 서버를 띄우는 설정 `.claude/launch.json`(`jarvis-fake`)을 추가했다. 공급자 4개를 모두 fake 로 지정해 키와 비용 없이 실행되고, 오늘 테스트로 쌓인 사용량에 걸리지 않게 이 실행에만 하루 한도를 높였다.
- `/chat` 화면이 오류 없이 열리는 것을 확인했다.
- 미완료: 설정 파일은 커밋하지 않았다. qa 가 만든 대화가 목록에 많이 섞여 있어 정리 여부를 사용자에게 확인해야 한다.

---
## 2026-12-22 14:17 ~ 14:17 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +30 / -0 |
| 커밋 | `f027a02` |

### 요청
- 지금까지 작업한 내용을 README 에 현행화하고 멈추기.

### 처리 결과
- `README.md` 에 키 없이 화면을 띄우는 방법과 fake 가 반응하는 문구, 대화 삭제 기능이 없다는 제약을 추가했다. 진척도 숫자(작업 16/20, 완료 기준 51/62)는 계획서와 같아 그대로 두었다.
- 앞 작업에서 만든 `.claude/launch.json` 을 함께 커밋하고, 구경용으로 띄운 개발 서버를 종료했다.
- 미완료: 2b T3(확인 카드 화면)부터 이어서 진행. 테스트로 쌓인 대화·메모 정리는 사용자 결정 대기.

---
## 2026-12-22 18:21 ~ 18:30 (약 9분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 16 files changed, +876 / -190 |
| 커밋 | `ef099c3` |

### 요청
- 2b단계 T3(메모 삭제 확인 카드 화면) 구현.

### 처리 결과
- `confirm-card.tsx` 로 답 아래에 확인 카드를 그리고, `/chat/[id]` 가 저장된 확인 작업을 읽어 새로고침 뒤에도 카드와 결과를 복원한다. 전송·스트림 처리는 `use-chat.ts` 로, 상태 계산은 테스트할 수 있게 `lib/` 의 순수 함수로 나눴다.
- 검수에서 첫 카드를 더블클릭하면 카드가 줄어들며 두 번째 클릭이 다음 메모의 삭제 버튼에 떨어질 수 있다는 차단 1건이 나왔다. 모든 카드가 함께 쓰는 600ms 클릭 잠금(`confirm-state.ts`)으로 막고 재검수를 통과했다.
- 삭제 요청의 응답을 못 받은 카드는 화면 타이머로 만료시키지 않는다. 이미 지워졌는데 "실행하지 않았다"고 표시하는 일을 막기 위해서다.
- 린트·타입·테스트 388개 통과, 브라우저와 qa 로 AC10 및 AC3·4·5·7·8 회귀 통과.
- 미완료: T4(일정 + 문서). 검증용 메모·대화(`t3…`, `qa3…`)가 개발 DB 에 남아 있다.

---
## 2026-12-22 18:27 ~ 18:38 (약 11분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 35 files changed, +2105 / -81 |
| 커밋 | `b8c7c1a` |

### 요청
- 2b단계 T4(일정 툴과 문서) 구현.

### 처리 결과
- `events` 테이블(0006, 로컬 DB 적용)과 툴 `create_event`·`list_events`·`delete_event` 를 추가했다. 시각은 항상 한국 시간으로 읽고, 삭제는 메모와 같은 확인 카드의 버튼으로만 실행된다. (자동 생성 1개 포함: drizzle 스냅샷)
- 시스템 프롬프트에 오전·오후가 없을 때, 지난 시각, 겹침 규칙을 넣었다. 실제 모델로 AC13 을 돌려 모두 통과했다.
- 검수 제안을 반영했다: 겹침 조회가 시간 초과된 뒤 늦게 저장되지 않게 막고, 과거 날짜의 표시도 +09:00 으로 고정했다.
- 린트·타입·테스트 454개 통과, qa 로 AC11·12·14 통과. 시험용 일정은 모두 지웠다.
- `architecture.md`, `stage-3.md`, README 를 현재 상태로 고쳤다. 2b단계 완료.
- 미완료: 3단계 T3·T4(음성). 시험용 메모·대화는 개발 DB 에 남아 있다.

---
## 2026-12-22 18:40 ~ 18:43 (약 3분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 14 files changed, +477 / -85 |
| 커밋 | `-` |

### 요청
- 화면을 아이언맨 영화의 자비스 같은 분위기로 디자인.

### 처리 결과
- `globals.css` 에 색과 배경을 정의하고 홈·채팅·도구 표시·확인 카드를 어두운 HUD 화면으로 바꿨다. 금색은 "확인 필요", 붉은색은 "삭제·오류"에만 쓴다.
- 영화 소재 없이 SVG 로 직접 그린 `arc-reactor.tsx` 를 넣었다. 답을 만드는 동안 빠르게 돌고, 시스템의 "동작 줄이기" 설정에서는 멈춘다. 상단에 실제 상태와 한국 시각을 표시한다.
- 좁은 화면(720px 이하)에서는 대화 목록을 위로 옮겼다. 도구 표시와 답 글이 붙어 보이던 간격도 고쳤다.
- 린트·타입·테스트 454개 통과, 브라우저에서 1280px·375px 화면과 메모 저장·삭제 카드·취소 동작을 확인했다.
- 미완료: 사용자 확인 전이라 커밋과 reviewer 검수를 하지 않았다.

---
## 2026-12-22 18:44 ~ 18:46 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 19 files changed, +988 / -98 (앞 디자인 작업의 미커밋분 포함) |
| 커밋 | `-` |

### 요청
- 자비스 화면을 더 화려하게.

### 처리 결과
- 리액터가 조립되며 켜지는 연출, 둘레의 고리·레이더(`hud-halo.tsx`), 떠다니는 입자와 훑는 빛(`hud-backdrop.tsx`), 답이 나오는 동안의 파형·커서·빛 효과, 확인 카드의 금빛 번쩍임을 넣었다. 삭제 버튼의 위치는 움직이지 않게 밝기만 바꾼다.
- 전부터 있던 버그 2건을 찾아 `use-chat.ts` 에서 고쳤다. 새 대화의 첫 답 직후 화면이 새로 만들어지면서 (1) 바로 보낸 글이 사라지고 (2) 첫 답이 실패하면 오류 문구가 사라졌다. 갱신이 끝날 때까지 입력을 막고, 실패한 턴에서는 갱신하지 않는다.
- 그 결과 첫 답이 실패한 새 대화는 다음 답이 성공할 때 사이드바에 나타난다.
- 린트·타입·테스트 454개 통과, 브라우저에서 두 버그의 수정 전후와 PC·375px 화면을 확인했다.
- 미완료: 사용자 확인 전이라 커밋과 reviewer 검수를 하지 않았다.

---
## 2026-12-22 18:47 ~ 18:49 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 22 files changed, +1491 / -162 (앞 디자인 작업의 미커밋분 포함) |
| 커밋 | `-` |

### 요청
- 새 대화 버튼, 대화 목록, 입력창, 보내기 버튼이 너무 단순하니 더 화려하게.

### 처리 결과
- 새 대화 버튼과 입력창을 모서리를 깎은 판에 테두리를 따라 빛이 도는 모양으로 바꾸고, 보내기 버튼에 도는 고리 아이콘과 반짝임을 넣었다. 입력창은 `composer.tsx` 로 분리하고 글자 수와 단축키 안내를 아래에 표시한다.
- 대화 목록을 번호가 붙은 타임라인 모양으로 바꾸고, 지금 보는 대화를 금색으로 표시하는 `conversation-link.tsx` 를 추가했다.
- 린트·타입·테스트 454개 통과, 브라우저에서 PC·375px 화면과 입력·전송·현재 대화 표시를 확인했다.
- 미완료: 사용자 확인 전이라 커밋과 reviewer 검수를 하지 않았다. 앞 작업에서 바꾼 "첫 답이 실패한 새 대화는 목록 갱신을 미룬다"가 `docs/stages/stage-1.md` 의 설명과 달라 사용자 확인이 필요하다.

---
## 2026-12-22 18:52 ~ 18:54 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 24 files changed, +1935 / -161 (앞 디자인 작업의 미커밋분 포함) |
| 커밋 | `-` |

### 요청
- 화면을 더 화려하게(세 번째 요청).

### 처리 결과
- 리액터를 마우스를 따라 기울어지는 입체 구조로 바꾸고 서로 다른 축으로 도는 고리, 퍼지는 파동, 불꽃과 전류(`hud-energy.tsx`)를 넣었다.
- 배경에 오로라와 원근 격자 바닥을 깔고, 입자가 마우스와 이어지게 했다. 캔버스 두 개가 같은 반복 코드를 쓰도록 `use-canvas-scene.ts` 로 뺐다(초당 30장 제한).
- 말풍선과 화면 네 귀퉁이를 HUD 틀로 바꾸고, 메시지를 보낼 때 충격파를 넣고, 시계에 날짜를 추가했다.
- 린트·타입·테스트 454개 통과, 브라우저에서 PC·375px 화면과 전송을 확인했다.
- 미완료: 움직임의 부드러움은 브라우저 패널에서 믿을 만한 값을 얻지 못했다. "동작 줄이기" 설정은 실제로 켜서 보지 않았다. 커밋과 reviewer 검수는 사용자 확인 뒤에 한다.

---
## 2026-12-22 18:56 ~ 18:58 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 29 files changed, +2419 / -161 (앞 디자인 작업의 미커밋분 포함) |
| 커밋 | `-` |

### 요청
- 화면을 더 화려하게(네 번째 요청).

### 처리 결과
- 가운데 평면 리액터를 입자로 된 3D 홀로그램 구체(`holo-orb.tsx`, WebGL)로 바꿨다. 흩어진 입자가 모여 구체가 되고, 답을 만드는 동안 빠르게 돌며 요동친다. 대화 중에는 글 뒤에 옅게 띄운다. 새 의존성은 없다.
- 입자 배치는 `lib/orb-geometry.ts` 로 나눠 테스트 3개를 추가했다. WebGL 을 쓸 수 없으면 기존 평면 리액터를 보여준다.
- 처음에는 두 셰이더의 uniform 정밀도가 달라 연결에 실패했다. 정밀도를 맞추고, 실패하면 콘솔에 이유를 남기게 했다.
- 글이 잘 읽히도록 답 말풍선의 배경을 더 불투명하게 했다.
- 린트·타입·테스트 457개 통과, 브라우저에서 홈·채팅·375px 화면과 전송·삭제 카드 표시를 확인했다.
- 미완료: 움직임의 부드러움과 "동작 줄이기" 설정은 실제로 확인하지 못했다. 커밋과 reviewer 검수는 사용자 확인 뒤에 한다.

---
## 2026-12-22 18:59 ~ 19:06 (약 7분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 35 files changed, +2531 / -165 (앞선 디자인 작업 전체 포함) |
| 커밋 | `dd1bfe4` |

### 요청
- 자비스 디자인을 확정하고, 검수가 끝나면 커밋과 푸시까지 진행.

### 처리 결과
- 검수에서 나온 차단 1건을 고쳤다. 첫 답이 실패한 뒤 "새 대화"를 눌러도 이전 대화가 남아, `new-chat-view.tsx` 가 화면을 새로 만들게 했다.
- 권장 3건도 반영했다. 답이 끝날 때 삭제 버튼이 밀리지 않게 하고, WebGL 컨텍스트가 유실되면 평면 리액터로 바꾸고, 판단 로직을 `lib/new-chat.ts` 로 빼 테스트 6개를 추가했다.
- `docs/stages/stage-1.md` 의 화면 동작 설명과 README 의 테스트 수를 맞췄다.
- 재검수 차단 0건, 린트·타입·테스트 463개 통과. 사용자가 재검수 직후 푸시를 요청해 별도 qa 는 하지 않았다.
- 미완료: 첫 답이 실패·중단된 새 대화로 뒤로 가기를 하면 주소와 화면이 어긋날 수 있다(stage-1.md 에 기록).

---
## 2026-12-22 19:08 ~ 19:14 (약 6분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 7 files changed, +93 / -3 |
| 커밋 | `3d48f36` |

### 요청
- 첫 답이 실패·중단된 새 대화로 뒤로 가기를 하면 주소와 화면이 어긋나는 문제 수정.

### 처리 결과
- 새 대화가 주소만 바꾼 방문 기록에 표시(`lib/history-mark.ts`)를 남기고, 뒤로·앞으로 가기로 그 기록에 오면 `history-guard.tsx` 가 페이지를 새로 읽게 했다. Next 가 이런 기록을 스스로 복원하지 못해 화면 안에서 갱신하는 방법은 쓸 수 없었다.
- 대화 화면이 제대로 열리면 `use-chat.ts` 가 표시를 지워, 성공한 대화는 전처럼 새로고침 없이 열린다.
- 테스트 4개를 추가하고 `docs/stages/stage-1.md` 의 알려진 문제를 해결된 동작으로 바꿨다.
- reviewer 차단 0건, 린트·타입·테스트 467개 통과. 브라우저(Chrome)에서 실패·중단·성공한 대화의 뒤로·앞으로 가기를 확인했다.

---
## 2026-12-22 19:23 ~ 19:24 (약 1분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +2 / -0 (바이너리 1개) |
| 커밋 | `0fd771e` |

### 요청
- 리드미 상단에 자비스 메인 타이틀 이미지 추가.

### 처리 결과
- 앱의 실제 홀로그램 화면을 가로 배너로 배치해 찍은 `docs/images/jarvis-title.jpg` 를 만들고 `README.md` 맨 위에 넣었다. 촬영용으로만 화면 배치를 바꿨고 앱 코드는 고치지 않았다.

---
## 2026-12-22 23:20 ~ 23:28 (약 8분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +309 / -3 |
| 커밋 | `fbeb9bb` |

### 요청
- 6단계(메모리) 설계 시작.

### 처리 결과
- `docs/stages/stage-6.md` 를 새로 썼다. 사용자 기억(짧은 문장 목록)과 지난 대화 검색(낱말 → 의미 검색) 두 층으로 나누고, 작업 4개·완료 기준 15개·결정 사항 10개를 정리했다.
- Voyage AI 의 가격·데이터 정책과 Claude Haiku 5.5 단가를 공식 문서에서 확인해 예상 비용을 적었다. `README.md` 로드맵의 6단계 행을 계획서와 연결했다.
- 미완료: 사용자 승인 전이라 구현하지 않았다. Voyage 키 종류별 주소와 결제 수단 없는 계정의 호출 한도는 T4 에서 확인한다.

---
## 2026-12-22 23:29 ~ 23:36 (약 7분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 40 files changed, +2132 / -24 |
| 커밋 | `fbeb9bb` |

### 요청
- 6단계 설계 승인 후 T1(기억 저장·적용) 구현, 검수 통과 시 커밋.

### 처리 결과
- `remember_fact` 툴과 `memories` 테이블(0007)을 만들었다. 이번 사용자 메시지에 그대로 있는 구절만 저장해 웹 결과나 이전 답이 기억이 되지 않게 했고, 긴 번호·500자 초과 메시지·30건 초과는 거절한다.
- 기억은 시스템 프롬프트가 아니라 `wrapUntrusted` 로 감싼 별도 블록으로 매 LLM 호출에 보낸다. 조회가 실패하거나 1초를 넘으면 기억 없이 답한다.
- reviewer 차단 0건. 권장 의견에 따라 잠금을 `no key update` 로 바꾸고 DB 쪽 시간 제한 1초를 넣어, `memories` 가 막혀도 동시 채팅 12개가 2초 안에 끝나는 것을 확인했다(수정 전 약 11초).
- 테스트 490개 통과, fake 로 AC1~AC4 확인.
- 미완료: 실제 LLM 확인(AC9·AC12)은 비용이 들어 사용자 확인 후 진행한다.

---
## 2026-12-22 23:36 ~ 23:40 (약 4분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 23 files changed, +744 / -11 |
| 커밋 | `bcf1668` |

### 요청
- 6단계 T2(기억 화면·삭제) 구현, 끝나면 커밋하고 푸시.

### 처리 결과
- `/memory` 화면에서 기억을 모두 보고 한 건씩 지울 수 있게 했다. 줄 안에서 한 번 더 확인하고, 포커스는 "취소"로 옮기며, 더블클릭으로는 지워지지 않는다. 대화 사이드바와 "기억 저장" 칩에서 이 화면으로 갈 수 있다.
- 삭제는 `DELETE /api/memories/[id]` 로만 되고 출처 검사를 거친다. LLM 툴에는 연결하지 않았고, 지워 달라고 하면 화면을 안내하도록 프롬프트에 적었다.
- reviewer 차단 0건. 권장 3건을 반영했다: 답이 끝난 뒤에만 "기억 보기" 링크를 보임, 삭제 응답을 잃으면 서버 목록으로 다시 맞춤, 확인 질문을 스크린 리더에 연결.
- 테스트 510개 통과, fake 서버와 브라우저로 AC5·AC6 확인(별도 qa 에이전트는 실행하지 않음).
- 미완료: 실제 LLM 확인(AC9·AC12)은 비용이 들어 사용자 확인 후 진행한다.

---
## 2026-12-22 23:41 ~ 23:47 (약 6분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 27 files changed, +2487 / -55 |
| 커밋 | `96add8e` |

### 요청
- 6단계 T3(지난 대화 낱말 검색) 구현, 검수 통과하면 커밋하고 푸시.

### 처리 결과
- `search_conversations` 툴을 추가했다. 사용자 메시지와 바로 뒤의 답을 한 차례로 묶어, 맞은 낱말 수와 최신순으로 최대 5건을 날짜와 함께 돌려준다. 현재 대화와 검색을 한 차례는 뺀다.
- `messages.searchable` 을 추가하고(0008) 6단계 이전 대화는 검색에서 뺐다(0009). 기억을 지우면 같은 구절이 든 메시지도 검색에서 빠지고, 화면에 건수를 보여 준다. 대화 글은 남긴다.
- reviewer 차단 0건. 권장 3건을 반영했다: 줄바꿈 없는 공백이 든 글도 빠지게 함, 기억 삭제의 DB 제한 시간을 1초에서 10초로 늘림, 0009 되돌리기 명령에 시각 조건을 붙임. 자모가 분리된 한글도 검색되게 했다.
- 테스트 522개 통과, fake 서버로 AC7·AC8 확인(별도 qa 에이전트는 실행하지 않음). 검색·숨기기는 SQL 이라 자동 테스트가 없다.
- 미완료: 실제 LLM 이 알맞은 때에 검색하는지는 확인하지 않았다. 의미 검색은 T4 에서 한다.

---
## 2026-12-22 23:47 ~ 23:55 (약 8분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 29 files changed, +3297 / -47 |
| 커밋 | `b2d1681` |

### 요청
- 6단계 T4(의미 검색) 구현, 검수 통과하면 커밋하고 푸시.

### 처리 결과
- `packages/llm/src/embeddings` 에 Voyage·fake 어댑터를 만들고, pgvector 확장과 `message_embeddings`·`embedding_usage_daily` 를 추가했다(0010, 0011). 검색이 불렸을 때만 밀린 차례를 임베딩하며, 묶음·시간·하루 글자 수에 상한을 뒀다.
- `EMBEDDING_PROVIDER` 기본값은 `off` 라 켜기 전에는 대화 글이 외부로 나가지 않고 낱말 검색으로 동작한다. 기억을 지우면 해당 차례의 벡터도 지운다.
- reviewer 차단 0건. 권장 2건을 반영했다: 색인이 실패해도 이미 색인한 대화는 의미 검색하고 낱말 검색으로 보태며 10분 뒤 다시 시도, 외부로 보낼 글의 범위를 테스트로 고정.
- 테스트 550개 통과. fake 서버로 AC10 (a)~(e), build 로 AC14 확인(별도 qa 에이전트는 실행하지 않음). 합성 5,000차례 검색 25ms.
- 미완료: 실제 Voyage 키 확인(AC10(f), AC11)과 실제 LLM 확인(AC9, AC12, AC13), AC15 회귀 확인이 남았다.

---
## 2026-12-22 23:56 ~ 23:58 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +22 / -10 |
| 커밋 | `-` |

### 요청
- 6단계 기억 기능을 실제 AI 로 시험.

### 처리 결과
- `claude-haiku-5-5` 로 AC9·AC12·AC13 을 실행해 모두 통과했다. 기억 판단 20/20, 오염 시험 8/8, 첫 토큰 중앙값 612ms(기억 0건)·672ms(30건). 결과표를 `docs/stages/stage-6.md` 에 추가하고 토큰 증가량 가정값을 실측값으로 바꿨다.
- 낱말 검색만으로는 표현이 다른 질문 5개 중 3개를 찾았다. 없는 내용 3개는 모두 찾지 못했다고 답했다.
- 시험용 기억·메모는 모두 지웠고 시험 대화는 검색에서 뺐다. 코드 변경은 없다.
- 미완료: Voyage 키가 필요한 AC10(f)·AC11(a), 회귀 확인 AC15.

---
## 2026-12-22 23:59 ~ 2026-12-23 00:00 (약 1분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 3 files changed, +42 / -11 |
| 커밋 | `-` |

### 요청
- 6단계 작업 뒤에도 이전 단계 기능이 그대로 되는지 재확인(AC15).

### 처리 결과
- fake 서버에서 1단계 AC2~AC4, 2단계 AC1~AC3, 2b단계 AC2~AC5 를 다시 실행해 모두 통과했다. lint·typecheck·테스트 550개·`db:migrate` 재실행도 통과했고, dev 로그에 메모 내용이 남지 않았다.
- 브라우저에서 메모 삭제 카드도 확인했다(두 번 연속 눌러도 요청 1회, HTML 은 글자 그대로).
- `docs/stages/stage-6.md` 의 AC15 와 README 의 6단계 숫자(13/15)를 갱신했다. 코드 변경은 없다. 변경 규모에는 커밋하지 않은 직전 작업(실제 AI 시험 결과 문서)이 포함된다.
- 미완료: Voyage 키가 필요한 AC10(f)·AC11(a).

---
## 2026-12-23 00:02 ~ 00:12 (약 10분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 3 files changed, +253 / -0 |
| 커밋 | `-` |

### 요청
- 아이폰과 본인의 다른 PC 에서 혼자 쓰기 위한 배포 설계. 이 맥의 Docker 에 배포하는 방향.

### 처리 결과
- `docs/stages/stage-deploy.md` 를 새로 작성했다. 1차는 맥의 Docker 와 Tailscale Serve 로 본인 기기에서만 접속하고, 2차(선택)는 같은 구성을 VPS 로 옮긴다. 작업 4개, 완료 기준 16개, 열린 질문 6개.
- 맥을 덮으면 접속이 끊기는 한계, 로그인 화면 대신 Tailscale 계정 1개만 허용하는 이유, 백업·되돌리기 절차를 적었다. README 와 `docs/architecture.md` 의 단계 표에 배포 행을 추가했다.
- 필요한 공식 이미지가 arm64 로 있는 것을 확인했다. 설치·설정 변경과 코드 변경은 없다.
- 미완료: 사용자 승인 전. Serve 가 넘기는 Host 헤더와 standalone 이미지 동작은 구현 때 확인한다.

---
## 2026-12-23 00:13 ~ 00:19 (약 6분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 26 files changed, +745 / -39 |
| 커밋 | `497af74` |

### 요청
- 배포 설계를 추천안대로 승인. T1(접근 제한, 음성 끄기) 구현, 검수를 통과하면 커밋하고 푸시.

### 처리 결과
- `apps/web/src/proxy.ts` 와 `server/access.ts` 를 새로 만들어 모든 요청의 Host, `Tailscale-User-Login`, Origin 을 한 곳에서 검사한다. `APP_ORIGIN`·`APP_ALLOWED_LOGIN` 이 둘 다 없으면 지금처럼 이 컴퓨터에서만 열리고, 하나만 있으면 시작하지 않는다.
- 음성 키 없이 production 을 띄울 수 있게 `STT_PROVIDER`·`TTS_PROVIDER` 에 `off` 를 추가했다. 음성 API 는 사용량을 세기 전에 503 `voice_disabled` 를 돌려준다. 3단계 Q2 결정을 바꾼 것이라 `docs/stages/stage-3.md` 에도 적었다.
- reviewer 차단 0건. 권고를 반영해 확인 버튼·기억 삭제가 배포 주소에서 되는지와 proxy 가 모든 경로에 적용되는지를 테스트로 고정하고, 로그인 없는 상태 확인은 localhost 로만 좁혔다.
- AC1~AC4 통과(production 은 더미 키로 확인, 주소는 실행할 때만 넣어도 적용됨), 기존 단계 회귀 통과, 테스트 605개 통과. 권고 반영 뒤 production 서버는 다시 띄우지 않고 단위 테스트로 확인했다.
- 미완료: Tailscale 을 실제로 거친 접속은 T4 에서 확인한다. T2(아이폰 화면)~T4 남음.

---
## 2026-12-23 00:20 ~ 00:30 (약 10분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 23 files changed, +283 / -20 |
| 커밋 | `7049c54` |

### 요청
- 배포 T2(아이폰 화면) 구현, 검수를 통과하면 커밋하고 푸시.

### 처리 결과
- `apps/web/src/app/manifest.ts` 와 아이콘(`apps/web/public/`)을 추가해 홈 화면에서 주소창 없이 `/chat` 이 열리게 했다. 노치·홈 표시줄 여백은 `globals.css` 의 `--safe-*` 변수로 세 화면에 적용했다.
- 키보드가 올라오면 `components/viewport-height.tsx` 가 보이는 높이를 CSS 변수로 알려 입력창을 키보드 위에 둔다. 그동안 대화 목록과 안내 줄을 숨기고, 맨 아래를 보고 있었으면 마지막 메시지가 계속 보인다.
- iPhone 17 시뮬레이터(iOS 27.3)로 확인하며 두 가지를 고쳤다. 앱 모드에서 키보드를 닫은 뒤 `100dvh` 가 줄어든 채 남아 빈 띠가 생기는 문제는 `100lvh` 로, 첫 화면의 가로 스크롤(26px)은 넘침을 잘라 해결했다.
- reviewer 차단 0건. 화면을 돌릴 때 읽던 위치가 맨 아래로 옮겨질 수 있는 문제를 고치고 테스트로 고정했다. AC5 통과, 테스트 614개 통과.
- 특이사항: 가로 화면에서는 iOS 가 키보드 높이를 잘못 알려 줘 입력창이 가려진다. 보정할 수 없어 설계 문서에 한계로 적었다.
- 미완료: 실제 아이폰 확인(AC15)은 T4 에서 한다. T3·T4 남음.

---
## 2026-12-23 00:31 ~ 00:49 (약 18분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 9 files changed, +683 / -24 |
| 커밋 | `86532ae` |

### 요청
- 배포 T3(이 맥의 Docker 배포, 백업, 되돌리기) 구현, 끝나면 커밋하고 푸시.

### 처리 결과
- `Dockerfile` 과 `compose.prod.yml` 로 운영용 앱과 DB 를 개발용과 분리해 띄운다. 포트는 127.0.0.1 로만 열고, 비밀값은 저장소 밖 `prod.env` 에서만 읽는다. 이미지 빌드 때만 `apps/web/next.config.ts` 가 standalone 출력을 켠다.
- `scripts/prod.sh` 로 init, deploy, rollback, backup, restore, status, logs, start, stop 을 한다. 빌드나 상태 확인이 실패하면 이전 판을 유지하고, 복원에 실패하면 원래 DB 로 돌아간다.
- 시험용 프로젝트로 확인하며 고친 것: 끊긴 `docker exec` 때문에 PostgreSQL 전체가 다시 시작하는 문제(`init: true`), DB 실행 설정을 바꿔 배포해도 적용되지 않는 문제.
- reviewer 차단 1건(복원하려고 고른 백업이 정리 대상이 될 수 있음)을 고치고 재검수 통과. 백업 규칙은 가짜 docker 를 쓰는 `scripts/prod.test.ts`(5개)로 고정했다. 테스트 619개 통과.
- AC6~8, AC10~12 통과. 시험용 컨테이너, 볼륨, 이미지는 지웠다.
- 미완료: AC9 의 Docker Desktop 재시작은 다른 프로젝트 컨테이너도 함께 재시작되어 사용자 확인 뒤에 한다. 실제 키로 켜기와 T4 남음.

---
## 2026-12-23 00:49 ~ 00:50 (약 1분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 5 files changed, +146 / -5 |
| 커밋 | `-` |

### 요청
- 배포 T4(Tailscale 연결, 아이폰·PC 확인, 운영 문서) 시작.

### 처리 결과
- 접속, 안 열릴 때, 업데이트, 되돌리기, 복원, 분실, 끄기 절차를 `docs/operations.md` 에 정리하고 README 에 연결했다.
- 매일 13시 백업을 등록·해제하는 `scripts/prod.sh schedule on|off` 를 추가하고 가짜 launchctl 로 테스트했다(1개 추가). 실제 등록은 하지 않았다.
- `scripts/prod.sh init` 으로 저장소 밖 운영 폴더, 값이 빈 `prod.env`, 운영 DB 볼륨을 만들었다.
- 미완료: 사용자의 Tailscale 설치와 API 키 입력을 기다린다. 그 뒤 실제 배포, 전용망 연결(AC13), 아이폰·PC 확인(AC14·15), Docker Desktop 재시작(AC9)을 한다. reviewer 검수 전.

---
## 2026-12-24 11:36 ~ 11:38 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +3 / -3 |
| 커밋 | `-` |

### 요청
- 운영용 설정 입력을 마쳤으니 자비스를 켜고 Tailscale 에 연결.

### 처리 결과
- `scripts/prod.sh deploy HEAD` 로 `f41e5b0` 을 실제 키로 배포했다. 다른 프로젝트의 컨테이너는 그대로다.
- `tailscale serve --bg 3100` 으로 전용망에만 연결했다(Funnel 꺼짐). 전용망 주소의 `/chat` 200, 맥의 3100 포트 직접 접속 403, 다른 출처의 POST 403. 실제 AI 의 답이 나뉘어 도착했다. AC13 통과로 `docs/stages/stage-deploy.md` 와 README 를 고쳤다.
- 미완료: 아이폰·PC 확인(AC14·15), 잠자기 설정, 매일 백업 등록, Docker Desktop 재시작(AC9), T4 reviewer 검수와 커밋.

---
## 2026-12-24 11:39 ~ 11:39 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 0 files changed, +0 / -0 |
| 커밋 | `-` |

### 요청
- 운영 DB 의 매일 백업을 맥에 등록.

### 처리 결과
- `scripts/prod.sh schedule on` 으로 매일 13:00 백업을 예약 작업(LaunchAgent `com.jarvis-prod.backup`)으로 등록했다. 저장소 파일 변경은 없다.
- 예약 작업을 한 번 직접 실행해 종료 코드 0 과 새 백업 파일(권한 600)을 확인했다. 해제는 `scripts/prod.sh schedule off`.
- 미완료: 아이폰·PC 확인(AC14·15), 잠자기 설정, Docker Desktop 재시작(AC9), T4 reviewer 검수와 커밋.

---
## 2026-12-24 11:40 ~ 11:44 (약 4분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 6 files changed, +211 / -12 |
| 커밋 | `518102b` |

### 요청
- 배포 T4 에서 지금까지 바뀐 내용을 검수하고, 통과하면 커밋하고 푸시.

### 처리 결과
- 매일 백업을 등록·해제하는 `scripts/prod.sh schedule` 과 운영 절차 문서 `docs/operations.md` 를 커밋했다.
- reviewer 차단 2건을 고치고 재검수 통과: 문서의 `tailscale` 명령이 이 맥에 없어 앱 안의 전체 경로로 바꿨고, `prod.env` 를 잘못 고치면 앱이 꺼진다는 설명과 안전한 절차를 추가했다.
- 배포 전에 `APP_ORIGIN` 형식을 검사하고, 백업 예약은 실제로 해제됐는지 확인한 뒤 알리게 했다. 실제 예약도 새 방식으로 다시 등록해 확인했다.
- AC16 통과(완료 기준 13/16). 테스트 621개 통과.
- 미완료: 아이폰·PC 확인(AC14·15), Docker Desktop 재시작(AC9), 잠자기 설정(사용자).

---
## 2026-12-24 12:28 ~ 12:29 (약 1분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 3 files changed, +5 / -3 |
| 커밋 | `f609acf` |

### 요청
- Docker Desktop 을 다시 시작해 자비스가 저절로 켜지는지 시험.

### 처리 결과
- 백업한 뒤 재시작했다. 자비스는 손대지 않고 재시작 명령부터 12초 만에 health 200, 전용망 주소도 200, 메시지 건수 그대로다. AC9 통과(완료 기준 14/16).
- 자동 시작 설정이 없는 다른 컨테이너 4개(`jarvis-starter-db-1`, `pfdb-local`, `nest-powersync-*` 2개)는 멈춘 채라 다시 켜 시험 전 상태로 되돌렸다.
- 특이사항: `nest-powersync-storage-1` 은 메모리에만 저장해 재시작 때 비워졌고 원본 DB 에서 다시 동기화했다. 그 DB 에 쓰지 않는 복제 슬롯 `powersync_1_8b78` 이 남았다. 다른 프로젝트라 건드리지 않았다.
- `docs/operations.md` 에 개발용 DB 는 직접 켜야 한다고 적었다.
- 전원 연결 시 잠자기는 사용자가 이미 껐다(`sleep 0` 확인).
- 미완료: 아이폰·PC 확인(AC14·15).

---
## 2026-12-24 22:35 ~ 22:35 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +9 / -6 |
| 커밋 | `70606e2` |

### 요청
- 아이폰에서 확인한 결과를 먼저 기록.

### 처리 결과
- 사용자가 실제 아이폰에서 확인한 내용을 `docs/stages/stage-deploy.md` 와 README 에 적었다. AC15(아이폰 화면) 통과로 완료 기준은 15/16 이다.
- AC14 는 아이폰 부분(Wi-Fi 끄고 접속, 답 수신, 메모 저장과 삭제, Tailscale 끄면 차단)만 확인돼 체크하지 않고 확인한 것과 남은 것을 나눠 적었다.
- 미완료: 다른 PC 접속, 맥 화면이 꺼진 지 15분 뒤 접속, 맥을 덮었다 열기. 아이폰 가로 입력은 확인하지 않았다.

---
## 2026-12-24 22:36 ~ 22:48 (약 12분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 24 files changed, +1473 / -34 |
| 커밋 | `e7623e6` |

### 요청
- 3단계 T3(말하기 버튼, 녹음, 취소, 오류 표시) 시작. 검수를 통과하면 커밋하고 푸시.

### 처리 결과
- 말하기 버튼을 만들었다. 누르고 있다가 떼면 전송하고, 짧게 누르면 녹음이 고정된다. 순수 상태 기계(`voice-machine.ts`)와 브라우저 기능을 주입받는 `VoiceSession`(`voice-session.ts`)으로 나눠 녹음·업로드·취소 경합을 단위 테스트로 확인했다.
- 답을 받는 중에 멈추는 "중지" 버튼을 추가했다. `STT_PROVIDER=off` 이면 말하기 버튼을 숨겨, 음성을 끈 운영 환경에서는 화면이 달라지지 않는다(운영 빌드로 확인).
- 새 대화의 첫 음성 턴 뒤 화면이 새로 만들어지며 쓰던 글이 사라져 `draft-handoff.ts` 로 넘기게 했다.
- reviewer 차단 1건(실패한 턴 뒤 보낸 글이 되살아남)을 고치고 재검수 통과. 테스트 675개, 린트, 타입 검사 통과. 브라우저에서 가짜 마이크로 전송·고정·Space·Esc·권한 거부·중지·모바일 폭을 확인했다.
- 특이사항: 중지한 요청도 저장돼 다음 메시지와 합쳐져 LLM 에 전달된다(1단계부터 있던 동작). `stage-3.md` 리스크에 적었다.
- 미완료: 답변 읽어 주기와 E2E(T4), 실제 음성 공급자와 실기기 확인(AC12~14).

---
## 2026-12-24 22:48 ~ 22:58 (약 10분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 21 files changed, +989 / -32 |
| 커밋 | `4fd3160` |

### 요청
- T3 푸시 뒤 3단계 T4(답변 읽어 주기, Playwright 화면 시험) 진행. 끝나면 커밋하고 푸시.

### 처리 결과
- 음성으로 물은 답은 스스로 읽고, 나머지는 "듣기"로 읽는다. 새 대화는 첫 답 직후 화면이 새로 만들어져 읽기가 끊기므로 재생기(`lib/speaker.ts`)를 화면 밖에 하나만 두고 대화 id 로 잇는다. 다른 대화나 화면으로 가면 멈춘다.
- `TTS_PROVIDER=off` 이면 읽지 않고 "듣기"도 표시하지 않는다.
- Playwright 음성 시나리오 12개를 추가했다(`bun run test:e2e`). 설계의 포트 3100 은 운영 컨테이너가 쓰고 있어 3211 로 바꿨다. 시험용 Chromium(headless shell, 약 210MB)을 받았다.
- reviewer 차단 없음. 권장 사항인 "듣기" 연속 클릭 때의 중복 요청(비용)을 막고, 끝까지 재생됐는지 화면 시험에서 확인하게 했다.
- 테스트 690개, 화면 시험 12개, 린트, 타입 검사, 운영 이미지 빌드 통과. AC10·AC15 통과(3단계 11/15).
- 미완료: 이전 단계 기준 재실행(AC11 일부), 실제 음성 공급자 확인(AC12~14).

---
## 2026-12-24 22:59 ~ 22:59 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 0 files changed, +0 / -0 |
| 커밋 | `-` |

### 요청
- 푸시가 끝나면 아이폰에서 쓰는 자비스에 배포.

### 처리 결과
- `scripts/prod.sh deploy` 로 `f41e5b0` 에서 `4fd3160` 으로 올렸다(코드 변경 없음). 배포 직전 백업을 만들었고, 되돌릴 직전 버전으로 `f41e5b0` 이 남아 있다.
- 전용망 주소의 `/chat` 200, 직접 접속 403, Funnel 꺼짐, 앱 로그 오류 0건을 확인했다.
- 운영 설정에서 음성은 `off` 라 말하기 버튼과 "듣기"는 나오지 않는다(`/api/stt` 503 `voice_disabled`).
- 미완료: 음성을 켜려면 사용자가 ElevenLabs 키와 목소리 ID 를 운영 설정에 넣어야 한다.

---
## 2026-12-24 23:22 ~ 23:26 (약 4분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 9 files changed, +76 / -14 |
| 커밋 | `-` |

### 요청
- 중지한 요청이 다음 말과 섞여 처리되는 문제 수정.

### 처리 결과
- 원인은 `buildContext` 가 답이 없는 user 메시지를 다음 메시지와 합친 것이다. 합치지 않고 사이에 `[답변이 중단된 요청]` 표시를 넣고, 시스템 프롬프트에 "다시 부탁하거나 고쳐 말할 때만 처리한다"는 규칙을 추가했다. 오류로 끝난 턴과 기존 대화에도 적용된다. DB 변경은 없다.
- 다시 부탁받으면 이미 저장된 메모·일정이 있는지 먼저 확인하게 해 중복 저장을 줄였다.
- 새 시험이 예전 코드에서는 실패하고(메모가 저장됨) 고친 뒤에는 통과하는 것을 확인했다. 테스트 694개, 화면 시험 12개, 린트, 타입 검사 통과. reviewer 차단 없음, 프롬프트 문구 권장 3건 반영.
- 미완료: 실제 모델이 규칙을 따르는지 확인(비용 발생), 커밋과 운영 배포.

---
## 2026-12-24 23:42 ~ 23:43 (약 1분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 10 files changed, +95 / -14 |
| 커밋 | `-` |

### 요청
- 중지한 요청 분리 수정을 실제 AI로 시험.

### 처리 결과
- 개발용 자비스를 실제 모델로 띄워 네 상황(중지 후 다른 말, 저장 전 재요청, 저장 후 재요청, 시각 정정)을 시험했다. 1차 8회에서 저장은 모두 맞았지만, 다른 말을 했을 때 2회 중 1회 중지한 요청을 먼저 꺼냈다.
- `packages/llm/src/prompts/system.ts` 규칙을 "다른 이야기면 이번 메시지에만 답하고, 앞 요청이 있었다거나 완료되지 않았다는 말을 덧붙이지 않는다"로 구체화했다. 2차에서는 다른 말 12회 모두 실행·언급이 없었고, 나머지 세 상황도 1회씩 맞았다.
- 시험용 대화·메모·일정은 모두 지웠다. 테스트 694개, 린트, 타입 검사 통과.
- 미완료: 커밋과 운영 배포.

---
## 2026-12-24 23:44 ~ 23:44 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 9 files changed, +76 / -14 |
| 커밋 | `a805988` |

### 요청
- 중지한 요청 분리 수정을 커밋·푸시하고 운영 자비스에 배포.

### 처리 결과
- `buildContext` 의 중단 표시와 시스템 프롬프트 규칙, 테스트, 문서를 커밋하고 푸시했다. 실제 모델 시험까지 마친 내용 그대로다.
- 배포 결과는 다음 항목에 따로 적는다.

---
## 2026-12-24 23:44 ~ 23:44 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 코드 변경 없음(배포) |
| 커밋 | `a805988` |

### 요청
- 중지한 요청 분리 수정을 아이폰에서 쓰는 운영 자비스에 배포.

### 처리 결과
- `scripts/prod.sh deploy` 로 운영 릴리스를 `4fd3160fbe04` 에서 `a805988a8d45` 로 바꿨다. 배포 전 백업은 `deploy-20261224-234429.dump` 이고 직전 릴리스로 되돌릴 수 있다. DB 구조 변경은 없다.
- 확인: 전용 주소 `/chat` 200, localhost 직접 접속 403, Funnel 꺼짐, 앱 상태 정상. 운영 데이터에 시험 대화를 남기지 않으려고 실제 대화 시험은 개발 환경 결과로 갈음했다.
- 미완료: 아이폰에서 확인, 배포 AC14 나머지, 실제 음성 확인.

---
## 2026-12-28 10:12 ~ 10:14 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 1 file changed, +198 / -120 |
| 커밋 | `-` |

### 요청
- 프로젝트 README 를 가시성 있게 고치고 문장을 개조식으로 바꾸기.

### 처리 결과
- `README.md` 의 순서를 소개 → 진행 상황 → 기능 → 로컬 실행 → 아키텍처 → 문서 → 스타터 키트로 바꾸고 바로가기를 넣었다. 긴 진행 상황 문단은 요약 표와 "남은 일" 목록으로 나눴고, 세부 작업·툴 이름·스타터 키트는 접어 두었다.
- 서술문을 명사형으로 끝나는 개조식으로 바꿨다. 합계에 6단계와 배포를 포함해 작업 27/28, 완료 기준 86/93 으로 적었고, 빠져 있던 6단계 세부 작업과 운영 문서 링크를 추가했다.
- 단계별 숫자가 계획서 체크박스 수와 같은지, 내부 링크와 파일 링크가 모두 이어지는지 확인했다. 테스트 694개 통과, 브라우저로 표와 그림 표시 확인.
- 미완료: 커밋과 푸시.

---
## 2026-12-30 16:51 ~ 16:53 (약 2분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +4 / -5 |
| 커밋 | `-` |

### 요청
- 음성 기능을 넣은 뒤에도 1·2단계 기능이 그대로인지 재확인(3단계 AC11).

### 처리 결과
- 개발 서버를 fake 공급자로 띄워 1단계 AC2~AC4, 2단계 AC1~AC3 을 다시 실행해 모두 통과했다. 글로 물은 답은 음성 요청 0회, "듣기"는 1회인 것을 E2E 8번으로 확인했다.
- 테스트 694개, 화면 시험 12개, 린트, 타입 검사 통과. 코드 변경은 없다.
- `docs/stages/stage-3.md` 의 AC11 을 체크하고 README 를 3단계 12/15, 전체 87/93 으로 고쳤다. 시험 대화와 메모는 지웠다.
- 미완료: 3단계 AC12~AC14(ElevenLabs 키 필요), 커밋.

---
## 2026-12-30 16:58 ~ 17:04 (약 6분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +334 / -2 |
| 커밋 | `-` |

### 요청
- 5단계(멀티 에이전트) 설계 시작.

### 처리 결과
- 개발 DB 의 실제 모델 96턴과 공식 문서를 확인한 뒤 architect 가 `docs/stages/stage-5.md` 를 썼고, 메인이 검토해 미확인 2건(`server-only` 모듈 읽기, `tool_choice` 와 캐시)을 확인해 반영했다.
- 추천안: 80문항 평가셋으로 툴 선택 정확도를 먼저 재고, 기준에 못 미칠 때만 에이전트를 나눈다. 툴이 10개뿐이라 나누는 이득이 확인되지 않았고, 라우터 LLM 은 모든 턴을 늦추기 때문이다. MCP 는 붙일 서비스가 정해질 때까지 미룬다.
- README 에 5단계 링크와 숫자(작업 0/3, 완료 기준 0/12)를 넣었다. 코드 변경은 없다.
- 미완료: Q1~Q7 사용자 승인. 승인되면 `docs/architecture.md` 의 분리 기준도 바꾼다. 커밋하지 않음.

---
## 2026-12-30 17:05 ~ 17:16 (약 11분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 28 files changed, +2637 / -42 |
| 커밋 | `03d046f` |

### 요청
- 5단계 설계를 추천안대로 승인. T1(평가 도구와 문항)을 만들고 검수 통과하면 커밋·푸시.

### 처리 결과
- `apps/web/eval/` 에 문항 80개, 채점(`grade.ts`), 메모리 저장소, 실행기(`bun run eval:intent`)를 만들었다. 실제 채팅과 같은 맥락·프롬프트·에이전트 루프를 쓰고 저장소만 바꿔, 개발 DB 와 하루 한도를 건드리지 않는다. `--live` 가 없으면 모델을 부르지 않는다.
- 운영과 평가가 같은 툴 목록을 쓰도록 `chat-deps.ts` 의 목록을 `tool-registry.ts` 로 옮기고, 툴별 분야 표 `packages/tools/src/domains.ts` 를 추가했다. 개발 서버(fake)에서 채팅·메모·일정·검색 15건이 전과 같은 것을 확인하고 시험 데이터는 지웠다.
- reviewer 차단 1건(시험용 가짜 키 문구가 노출 검사에 걸림)과 권장 사항을 모두 고치고 재검수 통과. 안전 문항을 재지 못하면 결과를 무효로 하고, 검색·중복 저장·입력 채점이 실제 동작과 맞게 했다.
- 테스트 722개, 린트, 타입 검사 통과. 새로 받은 패키지는 없다(`server-only` 를 `apps/web` 에도 명시).
- 미완료: 문항 정답 사용자 확인(Q4), T2 실제 모델 측정, T3 캐시 시험.

---
## 2026-12-30 17:18 ~ 17:22 (약 4분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 4 files changed, +36 / -12 |
| 커밋 | `-` |

### 요청
- 문항 정답 확인 완료. 5단계 T2(실제 모델 기준선 측정과 판단) 진행.

### 처리 결과
- 80문항 × 3회를 `claude-haiku-5-5` 로 풀어 분야 97.9%, 툴 선택 97.5%, 입력 100%, 안전 100% 로 합격선을 모두 넘었다. 틀린 6턴 중 다른 분야의 툴을 고른 경우가 없어 승인된 기준에 따라 에이전트를 나누지 않는 것으로 판단했다.
- 첫 글자 중앙값은 인사 704ms, 시간 질문 1,379ms. 평가 비용은 계산값 $0.34(안전 문항 예비 실행 포함)이고 지연 측정분은 따로다.
- 개발 DB 와 하루 사용량은 평가 전후가 같았다. 지연 측정으로 생긴 대화 22건은 지웠다.
- `docs/architecture.md` 와 `docs/stages/stage-6.md` 의 분리 기준을 "툴 20개 초과 또는 평가 미달"로 바꾸고, 결과를 `docs/stages/stage-5.md` 에 적었다. 코드 변경은 없다.
- 미완료: "앞으로 짧게 대답해 줘"를 기억에 저장하지 않는 문제(3회 모두), T3 캐시 시험, 커밋.

---
## 2026-12-30 17:23 ~ 17:29 (약 6분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 6 files changed, +74 / -12 |
| 커밋 | `-` |

### 요청
- "앞으로 짧게 대답해 줘"를 기억에 저장하지 않는 문제 수정(5단계 평가의 remember-3, 3회 모두 실패).

### 처리 결과
- `packages/llm/src/prompts/system.ts` 에 규칙 한 줄을 추가했다. 자비스가 말로만 약속하고 저장하지 않아 다음 대화에서 잊던 것을, 정해 준 말투·호칭·답 길이·형식은 답하기 전에 저장하도록 했다. "이번에는"처럼 지금만 해당하는 요청과, 다뤄 달라고 준 글 속의 요청은 저장하지 않는다.
- 문구는 세 번 만에 확정했다. 첫 문구는 붙여 넣은 글을 제외하지 않는다는 reviewer 지적을, 둘째 문구는 맞춤법을 봐 달라고 준 문장을 저장한 시험 결과를 반영했다.
- 실제 모델 확인: remember-3 이 0/3 → 3/3, 80문항 × 3회 합격(툴 선택 98.3%, 안전 100%). 평가 문항 밖 표현으로 저장할 말 25/25, 저장하면 안 되는 말 40/40, 새 대화에서 지켜짐 10/10. 개발 DB 의 기록 수는 전후가 같았다.
- 테스트 722개, 린트, 타입 검사 통과. reviewer 재검수 통과.
- 미완료: 커밋, 운영 배포, T3 캐시 시험. 이번에 쓴 임시 시험 문장은 평가 문항에 넣지 않았다.

---
## 2026-12-30 17:31 ~ 17:31 (약 0분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 1 file changed, +1 / -0 |
| 커밋 | `cb73096` |

### 요청
- 말투 요청 저장 수정을 커밋·푸시하고 운영(아이폰 자비스)에 배포.

### 처리 결과
- 수정(`cb73096`)과 문서(`9de7743`)를 푸시하고 `scripts/prod.sh deploy cb73096` 으로 배포했다. 실행 중인 커밋은 `cb7309671205`, 직전은 `a805988a8d45`, 배포 직전 백업은 `deploy-20261230-173126.dump`.
- 사설 주소의 `/chat` 접속, 허용되지 않은 직접 접속 차단, 새 규칙이 이미지에 들어 있는 것, 오류 로그가 없는 것을 확인했다. 다른 컨테이너는 그대로다.
- 운영에서는 실제 대화를 보내 보지 않았다(사용자 기억에 시험 내용이 남기 때문).
- 미완료: 아이폰에서 말투 저장 확인(사용자), T3 캐시 시험.

---
## 2026-12-30 17:32 ~ 17:36 (약 4분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 2 files changed, +21 / -6 |
| 커밋 | `-` |

### 요청
- 5단계 T3(프롬프트 캐시 시험) 진행.

### 처리 결과
- 시스템 프롬프트를 매번 같은 부분과 턴마다 바뀌는 부분으로 나눠 앞부분만 캐시하는 코드를 만들어, 끔 → 켬 → 끔 → 켬 순서로 실제 모델 지연을 쟀다(총 88턴).
- 첫 글자 중앙값이 인사 682 → 700ms, 시간 질문 1,417 → 1,482ms 로 줄지 않았다. 캐시는 호출마다 약 6,000토큰을 읽고 있었다. 승인된 조건(100ms 이상 단축)에 못 미쳐 코드를 되돌리고 수치만 `docs/stages/stage-5.md` 에 남겼다.
- 되돌린 뒤 테스트 722개와 타입 검사 통과. 시험으로 생긴 대화 88건은 지웠다. 앱 코드 변경이 없어 reviewer 검수와 배포는 하지 않았다.
- 미완료: 5단계 AC11(비노출), AC12(회귀), 커밋.

---
## 2026-12-30 17:37 ~ 17:40 (약 3분)

| 항목 | 내용 |
| --- | --- |
| 브랜치 | `main` |
| 작업 디렉터리 | `/Users/kihwan/etc/jarvis-starter` |
| 변경 규모 | 3 files changed, +42 / -10 |
| 커밋 | `-` |

### 요청
- 5단계 마지막 확인(AC11 키 비노출, AC12 회귀) 진행.

### 처리 결과
- AC11: 평가 코드·문서와 결과 파일에 키 형태의 글자 0건, 결과 폴더는 git 제외 확인.
- AC12: fake 개발 서버에서 1단계(스트리밍·저장·이어 말하기), 2단계(메모·시각·검색), 2b단계(삭제 확인, 동시 확인, 취소·만료, 대상 변경, 남의 작업), 6단계(기억 저장·거절, 지난 대화 검색) 29개 항목 모두 통과. 린트, 타입 검사, 단위 테스트 722개, E2E 12개 통과.
- 5단계를 완료로 표시했다(작업 3/3, 완료 기준 12/12). 측정 결과에 따라 에이전트는 나누지 않는다. `README.md` 의 진행 숫자와 남은 일을 맞췄다.
- 시험으로 생긴 대화·메모·일정·기억만 지웠다. 앱 코드 변경은 없다.
- 미완료: 커밋.

---

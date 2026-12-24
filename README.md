![JARVIS: 말로 요청하면 이해하고, 답하고, 실행하는 음성 AI 비서. 파란 입자로 된 홀로그램 구체와 금빛 고리](docs/images/jarvis-title.jpg)

# Jarvis — 음성 AI 비서

말로 요청하면 이해하고, 음성으로 답하고, 실제 작업(일정·메모·검색·PC 조작)까지 실행하는 개인 음성 비서.
텍스트 비서를 먼저 완성한 뒤 툴 호출 → 음성 → 실시간 대화 → 멀티 에이전트 → 장기 기억 순으로 단계별로 확장한다.

## 아키텍처 (최종 목표)

![Jarvis 아키텍처: 클라이언트 → 음성 계층 → 라우터 에이전트 → 일정·메모 / 검색·정보 / PC·스마트홈 에이전트 → 도구·메모리 계층](docs/images/architecture.png)

요청은 위에서 아래로 흐르고, 답은 같은 길을 거꾸로 올라간다.

| 계층 | 하는 일 |
| --- | --- |
| **클라이언트** | 웹 UI, 마이크 입력, 스피커 출력. 서버와는 WebSocket/WebRTC 로 주고받는다. |
| **음성 계층** | VAD(말 시작·끝 감지), STT(음성 → 텍스트), TTS(텍스트 → 음성)를 스트리밍으로 처리한다. 말 끊기(barge-in)도 여기서 다룬다. |
| **라우터 에이전트** | 요청의 의도를 분류해 알맞은 전문 에이전트로 보낸다. 삭제·전송·결제·PC 조작처럼 되돌리기 어려운 작업은 실행 전에 사용자 확인을 받는다. 빠르고 저렴한 모델을 쓴다. |
| **일정·메모 에이전트** | 캘린더 일정, 할 일, 메모를 다룬다. |
| **검색·정보 에이전트** | 웹 검색과 내 문서 검색(RAG)으로 답의 근거를 찾는다. |
| **PC·스마트홈 에이전트** | 앱 실행, 스마트홈 기기 제어. 모든 동작이 확인 대상이다. |
| **도구·메모리 계층** | MCP 도구와 외부 API 호출, PostgreSQL(pgvector)에 대화 기억을 저장한다. |

설계 원칙:

- **텍스트 먼저, 음성은 나중에.** 문제가 생겼을 때 LLM·툴 쪽인지 음성 쪽인지 나눠 볼 수 있게 한다.
- **에이전트 1개 + 툴 여러 개로 시작.** 2~4단계는 단일 에이전트로 운영하고, 툴이 10개를 넘거나 툴 선택 오류가 잦아지면 5단계에서 라우터 + 전문 에이전트로 나눈다.
- **모든 툴은 Zod 스키마 + `requiresConfirmation` 플래그**를 가진다. 확인이 필요한 툴은 확인 없이는 실행되지 않는다(fail-closed).
- **외부 데이터는 명령이 아니다.** 웹 검색 결과 같은 외부 내용은 `<untrusted_data>` 로 감싸 LLM 에 넘기고, 그 안의 지시는 따르지 않는다(프롬프트 인젝션 방지).
- **LLM 공급자는 어댑터로 감싼다**(`packages/llm`). 비용 폭주를 막으려고 사용자당 일일 요청·토큰 한도를 둔다.

자세한 내용: [`docs/architecture.md`](docs/architecture.md), 단계별 계획서: [아래 표](#단계-로드맵과-진행-상황)

## 단계 로드맵과 진행 상황

**2026-12-24 기준: 2b단계 완료. 6단계(메모리)는 T4(의미 검색)까지 구현하고 실제 AI 로 확인했다. Voyage 키로 하는 의미 검색 확인만 남았다. 3단계(음성 입출력)는 말하기 버튼과 답변 읽어 주기까지 가짜 음성으로 완성했다. 실제 음성 확인에는 ElevenLabs 키가 필요하다.** 0~3단계에서 작업 20/20, 완료 기준 58/62 를 마쳤다. 테스트는 694개이고 모두 통과한다. 배포(내 기기에서만 접속)는 설계를 승인받아 T3(접근 제한, 음성 끄기, 아이폰 화면, Docker 배포와 백업)까지 마쳤고, 2026-12-24 에 실제로 켜서 전용망에 연결했다. 아이폰에서는 홈 화면에 추가해 쓰는 것까지 확인했다. 다른 PC 접속과 맥 화면이 꺼졌을 때·덮었을 때의 확인이 남았다.

단계마다 계획서를 먼저 쓰고, 승인을 받은 뒤 구현한다. 요구사항·설계·작업 분할·완료 기준(AC)·결정 사항의 원본은 계획서이고, 이 표는 그 목차다.

| 단계 | 목표 | 계획서 | 작업 | 완료 기준 | 상태 |
| --- | --- | --- | --- | --- | --- |
| 0. 기반 | 모노레포, Next.js, DB, 린트/테스트 | [stage-0.md](docs/stages/stage-0.md) | 4/4 | 10/10 | 완료 |
| 1. 텍스트 비서 | 채팅 UI, LLM 스트리밍, 대화 저장 | [stage-1.md](docs/stages/stage-1.md) | 4/4 | 11/11 | 완료 |
| 2. 툴 호출 | 현재 시간, 메모 저장, 웹 검색 | [stage-2.md](docs/stages/stage-2.md) | 4/4 | 12/12 | 완료 |
| 2b. 메모·일정 | 메모 조회·삭제, 일정, 삭제 확인 화면 | [stage-2b.md](docs/stages/stage-2b.md) | 4/4 | 14/14 | 완료 |
| 3. 음성 입출력 | 버튼 누르고 말하기, STT, TTS | [stage-3.md](docs/stages/stage-3.md) | 4/4 | 11/15 | 진행 중(실제 음성 확인 남음) |
| 4. 실시간 대화 | VAD, 말 끊기, 스트리밍 TTS | 작성 전 | - | - | 예정 |
| 5. 멀티 에이전트 | 라우터 + 전문 에이전트, MCP | 작성 전 | - | - | 예정 |
| 6. 메모리 | 사용자 기억, 지난 대화 검색(pgvector) | [stage-6.md](docs/stages/stage-6.md) | 4/4 | 13/15 | 진행 중(Voyage 확인 남음) |
| 7. 확장 | 웨이크 워드, PC 조작, 스마트홈 | 작성 전 | - | - | 예정 |
| 배포 | 이 맥의 Docker + Tailscale 로 내 기기에서만 접속 | [stage-deploy.md](docs/stages/stage-deploy.md), [운영 방법](docs/operations.md) | 3/4 | 15/16 | 진행 중 |

### 단계별 작업

<details>
<summary><b>0단계: 기반</b> (완료)</summary>

- [x] T1 모노레포 골격 + 도구
- [x] T2 환경변수 검증(`packages/shared`)
- [x] T3 DB 패키지 + 로컬 PostgreSQL
- [x] T4 웹 앱 + `/api/health`

</details>

<details>
<summary><b>1단계: 텍스트 비서</b> (완료)</summary>

- [x] T1 LLM 어댑터(`packages/llm`) + 환경변수
- [x] T2 대화·메시지·사용량 테이블과 저장 함수
- [x] T3 `POST /api/chat` 스트리밍
- [x] T4 채팅 화면

</details>

<details>
<summary><b>2단계: 툴 호출</b> (완료)</summary>

- [x] T1 LLM 어댑터에 툴 호출 추가
- [x] T2 툴 기반(`packages/tools`) + 현재 시간·메모
- [x] T3 웹 검색(Tavily)
- [x] T4 에이전트 루프 + 툴 칩 화면

</details>

<details>
<summary><b>2b단계: 메모·일정 툴 + 확인 화면</b> (완료)</summary>

- [x] T1 메모 조회 + 서버를 127.0.0.1 로 고정 + 프롬프트에 현재 시각
- [x] T2 확인 기반 + 메모 삭제 API
- [x] T3 확인 카드 화면
- [x] T4 일정 + 문서

</details>

<details open>
<summary><b>3단계: 음성 입출력</b> (진행 중)</summary>

- [x] T1 음성 어댑터(`packages/speech`) + 환경변수
- [x] T2 음성 사용량 테이블 + `/api/stt`, `/api/tts`
- [x] T3 말하기 버튼, 녹음, 취소, 오류 표시
- [x] T4 답변 읽어 주기 + Playwright E2E

</details>

<details>
<summary><b>배포: 내 기기에서만 접속</b> (진행 중)</summary>

- [x] T1 접근 제한(주소·Tailscale 계정) + 음성 끄기 설정
- [x] T2 아이폰 화면(홈 화면 추가, 안전 영역, 키보드)
- [x] T3 Docker 배포, 백업, 되돌리기
- [ ] T4 Tailscale 연결과 아이폰·PC 확인 (아이폰 완료, PC 와 맥 덮기 남음)

</details>

### 문서 목록

| 문서 | 내용 |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | 전체 구조, 디렉터리, 단계 로드맵 |
| [docs/stages/](docs/stages/) | 단계별 계획서(위 표) |
| [WORK_LOG.md](WORK_LOG.md) | 작업 기록: 요청, 처리 결과, 커밋, 미완료 항목 |
| [CLAUDE.md](CLAUDE.md) | 개발 규칙: 작업 방식, 코딩·안전 규칙 |

관리 규칙: 새 계획서를 만들면 표에 링크를 추가한다. 작업이나 완료 기준이 통과하면 계획서의 체크박스와 이 표의 숫자·상태를 같은 커밋에서 고친다.

### 현재 구현 범위

지금은 그림의 일부만 구현돼 있다. 웹 채팅 UI → 에이전트 1개(LLM 툴 호출 루프) → 툴 10개 → PostgreSQL 이다.

| 기능 | 상태 | 어디까지 확인했나 |
| --- | --- | --- |
| 텍스트 채팅, 대화 저장 | 사용 가능 | 실제 모델 |
| 현재 시간, 메모 저장(`get_current_time`, `save_memo`) | 사용 가능 | 실제 모델 |
| 웹 검색(`web_search`) | 사용 가능 | 실제 모델 + 실제 Tavily |
| 메모 조회·검색(`list_memos`) | 사용 가능 | 실제 모델 |
| 메모 삭제(`delete_memo`, `POST /api/actions/[id]`) | 사용 가능(카드의 버튼을 눌러야 삭제) | 실제 모델(버튼 동작은 fake 로 확인) |
| 일정 등록·조회·삭제(`create_event`, `list_events`, `delete_event`) | 사용 가능(Jarvis DB 에만 저장, 삭제는 버튼 확인) | 등록·조회는 실제 모델, 삭제는 fake 만 |
| 기억 저장·적용, 기억 화면(`remember_fact`, `/memory`) | 사용 가능(삭제는 화면에서만) | 실제 모델(삭제 버튼은 fake 로 확인) |
| 지난 대화 검색(`search_conversations`) | 낱말 검색은 사용 가능(6단계 이전 대화는 제외). 의미 검색은 `EMBEDDING_PROVIDER=voyage` 와 키를 넣어야 켜짐 | 낱말 검색은 실제 모델, 의미 검색은 fake 만 |
| 말하기 버튼(`/api/stt`) | 사용 가능(`STT_PROVIDER=off` 이면 버튼이 나오지 않음) | fake 만. 실제 ElevenLabs 는 미확인 |
| 답변 읽기(`/api/tts`) | 사용 가능(음성으로 물은 답은 스스로 읽고, 나머지는 "듣기". `TTS_PROVIDER=off` 이면 나오지 않음) | fake 만. 실제 ElevenLabs 는 미확인 |

다음 순서: 3단계 실제 음성 확인(ElevenLabs 키) → 6단계 Voyage 확인.

알려진 제약:

- 로그인이 없다. 그래서 `dev`·`start` 서버는 이 컴퓨터(127.0.0.1)에서만 접속된다.
- fake 로 한 요청도 하루 사용량에 합산된다. 테스트를 많이 한 날은 채팅이 한도에 걸릴 수 있다(`LLM_DAILY_REQUEST_LIMIT`).
- 의미 검색을 켜면 지난 대화를 찾을 때 대화 글이 Voyage 로 전송된다. 켜기 전에 Voyage 계정에서 학습 거부를 설정한다. 기본값(`off`)에서는 전송되지 않는다.
- 일정은 외부 캘린더와 연동되지 않고 알림·반복·수정도 없다.
- 대화 삭제 기능이 없다. 검증하면서 만든 대화와 메모(`qa…`, `t2x…`)가 개발 DB 에 남아 목록에 보인다.

## 기술 스택

Bun 모노레포 · Next.js(App Router) + TypeScript(strict) · PostgreSQL + Drizzle ORM · Zod · Vitest · Biome · LLM 어댑터(Anthropic, 개발용 fake) · 음성 어댑터(ElevenLabs, 개발용 fake)

## 로컬 실행

```bash
cp .env.example .env.local   # 값 채우기(실제 키는 .env.local 에만)
bun install
bun run db:up && bun run db:migrate
bun run dev                  # http://localhost:3000/chat
```

이미 `.env.local` 이 있으면 `.env.example` 에 새로 생긴 키를 옮겨 적는다. 3단계부터 `STT_PROVIDER`, `TTS_PROVIDER` 가 필수이고, 없으면 `dev` 와 `db:migrate` 가 실행되지 않는다(키 없이 쓰려면 둘 다 `fake`).

키와 비용 없이 화면만 보려면 공급자를 모두 fake 로 지정해 띄운다. Claude 데스크톱 앱에서는 `.claude/launch.json` 의 `jarvis-fake` 설정이 같은 일을 한다(하루 한도도 높여 둠).

```bash
LLM_PROVIDER=fake WEB_SEARCH_PROVIDER=fake STT_PROVIDER=fake TTS_PROVIDER=fake bun run dev
```

fake 는 정해진 문구에만 도구를 쓴다: `우유 사기 메모해줘`, `메모 목록`, `우유 메모 지워줘`(확인 카드가 뜬다), `일정 등록 2027-01-15T15:00 치과`, `일정 목록`, `치과 일정 지워줘`, `지금 몇 시야`, `자비스 검색해줘`. 메모·일정과 대화는 로컬 DB 에 실제로 저장된다.

테스트·검사: `bun run test`(Vitest, `bun test` 아님) · `bun run lint` · `bun run typecheck`

음성 화면 시험: 개발 서버를 끄고 `bun run test:e2e`(Playwright, 공급자는 모두 fake). 처음 한 번은 `apps/web` 에서 `bunx playwright install --only-shell chromium` 으로 시험용 브라우저를 받는다. 개발 DB 에 대화와 사용량이 남는다.

---

## 스타터 키트 사용법

### 1. 설치 위치

이 폴더의 내용을 **프로젝트 루트**에 그대로 복사한다. (숨김 폴더 `.claude/` 포함)

```
my-jarvis/
├─ CLAUDE.md
├─ .claude/agents/architect.md
├─ .claude/agents/reviewer.md
├─ .claude/agents/qa.md
└─ docs/...
```
macOS Finder에서 `.claude` 폴더가 안 보이면 `Cmd + Shift + .` 로 숨김 파일 표시.

### 2. 시작

```bash
cd my-jarvis
git init
claude
```

### 3. 로드 확인

Claude Code 안에서:

```
사용 가능한 서브에이전트 목록 알려줘
```
architect, reviewer, qa가 보이면 성공. 안 보이면 `claude --debug`로 실행해 로그 확인.

### 4. 첫 요청 (복사해서 사용)

```
CLAUDE.md의 작업 방식대로 0단계를 진행해줘.
1) architect 에이전트로 docs/stages/stage-0.md 검토·보완하고 열린 질문을 나한테 물어봐
2) 내가 승인하면 구현
3) reviewer 에이전트로 검수, [차단] 항목은 수정 후 재검수
4) qa 에이전트로 완료 기준 검증
5) 통과하면 커밋하고 결과 요약
```

### 5. 직접 호출하고 싶을 때

- `@agent-reviewer 방금 변경사항 검수해줘`
- `qa 에이전트로 stage-1 완료 기준 다시 테스트해줘`

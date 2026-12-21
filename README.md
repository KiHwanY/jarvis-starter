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

자세한 내용: [`docs/architecture.md`](docs/architecture.md), 단계별 설계: [`docs/stages/`](docs/stages/)

## 단계 로드맵과 진행 상황

| 단계 | 목표 | 상태 |
| --- | --- | --- |
| 0. 기반 | 모노레포, Next.js, DB, 린트/테스트 | 완료 |
| 1. 텍스트 비서 | 채팅 UI, LLM 스트리밍, 대화 저장 | 완료 |
| 2. 툴 호출 | 현재 시간, 메모 저장, 웹 검색 | 진행 중 |
| 3. 음성 입출력 | 버튼 누르고 말하기, STT, TTS | 예정 |
| 4. 실시간 대화 | VAD, 말 끊기, 스트리밍 TTS | 예정 |
| 5. 멀티 에이전트 | 라우터 + 전문 에이전트, MCP | 예정 |
| 6. 메모리 | pgvector 장기 기억, 선호 요약 | 예정 |
| 7. 확장 | 웨이크 워드, PC 조작, 스마트홈 | 예정 |

현재 구조(2단계)는 그림의 일부만 구현돼 있다. 웹 채팅 UI → 에이전트 1개(LLM 툴 호출 루프) → 툴 3개(`get_current_time`, `save_memo`, `web_search`) → PostgreSQL 이다.

## 기술 스택

Bun 모노레포 · Next.js(App Router) + TypeScript(strict) · PostgreSQL + Drizzle ORM · Zod · Vitest · Biome · LLM 어댑터(Anthropic, 개발용 fake)

## 로컬 실행

```bash
cp .env.example .env.local   # 값 채우기(실제 키는 .env.local 에만)
bun install
bun run db:up && bun run db:migrate
bun run dev                  # http://localhost:3000/chat
```

테스트·검사: `bun run test`(Vitest, `bun test` 아님) · `bun run lint` · `bun run typecheck`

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

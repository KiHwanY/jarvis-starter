![JARVIS: 말로 요청하면 이해하고, 답하고, 실행하는 음성 AI 비서. 파란 입자로 된 홀로그램 구체와 금빛 고리](docs/images/jarvis-title.jpg)

# Jarvis — 음성 AI 비서

> 말로 요청하면 이해하고, 음성으로 답하고, 실제 작업까지 실행하는 개인 음성 비서

- **하는 일**: 일정·메모 관리, 웹 검색, 지난 대화 기억, PC 조작(예정)
- **쓰는 곳**: 내 아이폰과 PC. 전용망(Tailscale)으로만 접속
- **만드는 순서**: 텍스트 비서 → 툴 호출 → 음성 → 실시간 대화 → 멀티 에이전트 → 장기 기억

**바로가기**: [진행 상황](#진행-상황) · [기능](#기능) · [로컬 실행](#로컬-실행) · [아키텍처](#아키텍처) · [문서](#문서) · [스타터 키트](#스타터-키트-사용법)

## 진행 상황

2026-12-30 기준

| 작업 | 완료 기준(AC) | 테스트 | 배포 |
| :---: | :---: | :---: | :---: |
| **29/31** | **95/105** | **722개 통과** | **운영 중** |

| 단계 | 목표 | 작업 | 완료 기준 | 상태 |
| --- | --- | :---: | :---: | --- |
| [0. 기반](docs/stages/stage-0.md) | 모노레포, Next.js, DB, 린트·테스트 | 4/4 | 10/10 | ✅ 완료 |
| [1. 텍스트 비서](docs/stages/stage-1.md) | 채팅 화면, LLM 스트리밍, 대화 저장 | 4/4 | 11/11 | ✅ 완료 |
| [2. 툴 호출](docs/stages/stage-2.md) | 현재 시간, 메모 저장, 웹 검색 | 4/4 | 12/12 | ✅ 완료 |
| [2b. 메모·일정](docs/stages/stage-2b.md) | 메모 조회·삭제, 일정, 삭제 확인 화면 | 4/4 | 14/14 | ✅ 완료 |
| [3. 음성 입출력](docs/stages/stage-3.md) | 버튼 누르고 말하기, 답변 읽어 주기 | 4/4 | 12/15 | 🔄 확인 남음 |
| 4. 실시간 대화 | 말 시작·끝 감지, 말 끊기, 스트리밍 음성 | - | - | ⬜ 예정 |
| [5. 멀티 에이전트](docs/stages/stage-5.md) | 툴 선택 정확도 측정, 필요하면 분리 | 2/3 | 8/12 | 🔄 진행 중 |
| [6. 메모리](docs/stages/stage-6.md) | 사용자 기억, 지난 대화 검색 | 4/4 | 13/15 | 🔄 확인 남음 |
| 7. 확장 | 웨이크 워드, PC 조작, 스마트홈 | - | - | ⬜ 예정 |
| [배포](docs/stages/stage-deploy.md) | 이 맥의 Docker + Tailscale | 3/4 | 15/16 | 🔄 확인 남음 |

### 남은 일

- **배포**
  - 다른 PC에서 접속
  - 맥 화면이 꺼졌을 때와 맥을 덮었을 때 접속
- **3단계**
  - ElevenLabs 키로 실제 음성 확인
- **6단계**
  - Voyage 키로 의미 검색 확인
- **5단계**
  - 프롬프트 캐시 시험

<details>
<summary><b>단계별 세부 작업 보기</b></summary>

**0단계: 기반**

- [x] T1 모노레포 골격 + 도구
- [x] T2 환경변수 검증(`packages/shared`)
- [x] T3 DB 패키지 + 로컬 PostgreSQL
- [x] T4 웹 앱 + `/api/health`

**1단계: 텍스트 비서**

- [x] T1 LLM 어댑터(`packages/llm`) + 환경변수
- [x] T2 대화·메시지·사용량 테이블과 저장 함수
- [x] T3 `POST /api/chat` 스트리밍
- [x] T4 채팅 화면

**2단계: 툴 호출**

- [x] T1 LLM 어댑터에 툴 호출 추가
- [x] T2 툴 기반(`packages/tools`) + 현재 시간·메모
- [x] T3 웹 검색(Tavily)
- [x] T4 에이전트 루프 + 툴 칩 화면

**2b단계: 메모·일정 툴 + 확인 화면**

- [x] T1 메모 조회 + 서버를 127.0.0.1로 고정 + 프롬프트에 현재 시각
- [x] T2 확인 기반 + 메모 삭제 API
- [x] T3 확인 카드 화면
- [x] T4 일정 + 문서

**3단계: 음성 입출력**

- [x] T1 음성 어댑터(`packages/speech`) + 환경변수
- [x] T2 음성 사용량 테이블 + `/api/stt`, `/api/tts`
- [x] T3 말하기 버튼, 녹음, 취소, 오류 표시
- [x] T4 답변 읽어 주기 + Playwright E2E

**6단계: 메모리**

- [x] T1 기억 저장과 답변 반영
- [x] T2 기억 화면과 삭제
- [x] T3 지난 대화 낱말 검색
- [x] T4 의미 검색(실제 Voyage 키 확인 남음)

**배포: 내 기기에서만 접속**

- [x] T1 접근 제한(주소·Tailscale 계정) + 음성 끄기 설정
- [x] T2 아이폰 화면(홈 화면 추가, 안전 영역, 키보드)
- [x] T3 Docker 배포, 백업, 되돌리기
- [ ] T4 Tailscale 연결과 아이폰·PC 확인(아이폰 완료, PC와 맥 덮기 남음)

</details>

## 기능

현재 구조: 웹 채팅 화면 → 에이전트 1개 → 툴 10개 → PostgreSQL

| 기능 | 사용 | 실제 서비스로 확인 | 비고 |
| --- | :---: | :---: | --- |
| 텍스트 채팅, 대화 저장 | ✅ | ✅ | |
| 현재 시간 | ✅ | ✅ | |
| 웹 검색 | ✅ | ✅ | Tavily 사용 |
| 메모 저장·조회·검색 | ✅ | ✅ | |
| 메모 삭제 | ✅ | 일부 | 확인 카드의 버튼을 눌러야 삭제. 버튼은 fake로만 확인 |
| 일정 등록·조회 | ✅ | ✅ | Jarvis DB에만 저장 |
| 일정 삭제 | ✅ | - | 확인 카드의 버튼을 눌러야 삭제 |
| 사용자 기억, 기억 화면(`/memory`) | ✅ | 일부 | 삭제는 화면에서만 가능. 버튼은 fake로만 확인 |
| 지난 대화 검색(낱말) | ✅ | ✅ | 6단계 이전 대화는 제외 |
| 지난 대화 검색(의미) | 🔑 | - | `EMBEDDING_PROVIDER=voyage` |
| 말하기 버튼 | 🔑 | - | `STT_PROVIDER=elevenlabs`. `off`이면 버튼 숨김 |
| 답변 읽어 주기 | 🔑 | - | `TTS_PROVIDER=elevenlabs`. 음성 질문은 자동, 나머지는 "듣기" 버튼. `off`이면 숨김 |

- **사용**: ✅ 바로 사용 가능, 🔑 외부 서비스 키 필요
- **실제 서비스로 확인**: 실제 AI 모델이나 외부 서비스로 시험한 결과. `-`는 가짜 공급자(fake)로만 확인

<details>
<summary><b>툴과 API 이름 보기</b></summary>

| 기능 | 툴 / API |
| --- | --- |
| 현재 시간 | `get_current_time` |
| 웹 검색 | `web_search` |
| 메모 | `save_memo`, `list_memos`, `delete_memo` |
| 일정 | `create_event`, `list_events`, `delete_event` |
| 기억 | `remember_fact` |
| 지난 대화 검색 | `search_conversations` |
| 삭제 확인 | `POST /api/actions/[id]` |
| 음성 | `/api/stt`, `/api/tts` |

</details>

### 알려진 제약

- **로그인 없음**: `dev`·`start` 서버는 이 컴퓨터(127.0.0.1)에서만 접속 가능
- **일정**: 외부 캘린더 연동, 알림, 반복, 수정 미지원
- **대화 삭제 없음**: 검증용 대화와 메모(`qa…`, `t2x…`)가 개발 DB 목록에 남음
- **사용량 합산**: fake 요청도 하루 한도에 포함. 한도 조정은 `LLM_DAILY_REQUEST_LIMIT`
- **의미 검색의 외부 전송**: 켜면 대화 글이 Voyage로 전송됨. 켜기 전에 Voyage 계정에서 학습 거부 설정 필요. 기본값은 `off`

## 로컬 실행

### 1. 설치와 실행

```bash
cp .env.example .env.local   # 값 채우기(실제 키는 .env.local에만)
bun install
bun run db:up && bun run db:migrate
bun run dev                  # http://localhost:3000/chat
```

- **필수 값**: `STT_PROVIDER`, `TTS_PROVIDER`. 없으면 `dev`와 `db:migrate` 실행 불가. 키가 없으면 둘 다 `fake`
- **기존 `.env.local` 사용 시**: `.env.example`에 새로 생긴 키를 옮겨 적기

### 2. 키 없이 화면만 보기

```bash
LLM_PROVIDER=fake WEB_SEARCH_PROVIDER=fake STT_PROVIDER=fake TTS_PROVIDER=fake bun run dev
```

- **비용**: 없음
- **Claude 데스크톱 앱**: `.claude/launch.json`의 `jarvis-fake` 설정으로 같은 실행. 하루 한도도 높여 둠
- **저장**: 대화·메모·일정은 로컬 DB에 실제로 저장

fake는 정해진 문구에만 툴 사용

| 하려는 일 | 입력할 문구 |
| --- | --- |
| 메모 저장 | `우유 사기 메모해줘` |
| 메모 조회 | `메모 목록` |
| 메모 삭제(확인 카드) | `우유 메모 지워줘` |
| 일정 등록 | `일정 등록 2027-01-15T15:00 치과` |
| 일정 조회 | `일정 목록` |
| 일정 삭제(확인 카드) | `치과 일정 지워줘` |
| 현재 시간 | `지금 몇 시야` |
| 웹 검색 | `자비스 검색해줘` |

### 3. 테스트와 검사

| 명령 | 내용 |
| --- | --- |
| `bun run test` | 단위 테스트(Vitest). `bun test`는 사용 금지 |
| `bun run lint` | 린트·포맷 검사(Biome) |
| `bun run typecheck` | 타입 검사 |
| `bun run test:e2e` | 음성 화면 시험(Playwright, 공급자는 모두 fake) |

`test:e2e` 실행 조건

- 개발 서버를 끈 상태에서 실행
- 처음 한 번은 `apps/web`에서 `bunx playwright install --only-shell chromium` 실행
- 개발 DB에 대화와 사용량이 남음

## 아키텍처

최종 목표 기준. 요청은 위에서 아래로, 답은 반대로 이동

![Jarvis 아키텍처: 클라이언트 → 음성 계층 → 라우터 에이전트 → 일정·메모 / 검색·정보 / PC·스마트홈 에이전트 → 도구·메모리 계층](docs/images/architecture.png)

| 계층 | 역할 |
| --- | --- |
| **클라이언트** | 웹 화면, 마이크 입력, 스피커 출력. 서버와 WebSocket/WebRTC로 통신 |
| **음성 계층** | 말 시작·끝 감지(VAD), 음성 → 글(STT), 글 → 음성(TTS), 말 끊기(barge-in) |
| **라우터 에이전트** | 의도 분류 후 전문 에이전트로 전달. 되돌리기 어려운 작업은 사용자 확인. 빠르고 저렴한 모델 사용 |
| **일정·메모 에이전트** | 캘린더 일정, 할 일, 메모 |
| **검색·정보 에이전트** | 웹 검색, 내 문서 검색(RAG) |
| **PC·스마트홈 에이전트** | 앱 실행, 기기 제어. 모든 동작에 확인 필요 |
| **도구·메모리 계층** | MCP 도구, 외부 API, 대화 기억 저장(PostgreSQL + pgvector) |

### 설계 원칙

- **텍스트 먼저, 음성은 나중**: 문제의 원인이 LLM·툴인지 음성인지 구분하기 위함
- **에이전트 1개로 시작**: 툴 선택 정확도 97.5%로 지금은 나누지 않음. 툴이 20개를 넘거나, 평가 미달의 주원인이 다른 분야 툴 선택이면 분리
- **위험한 작업은 확인 필수**: 모든 툴에 Zod 스키마와 `requiresConfirmation` 표시. 확인 없이는 실행 불가(fail-closed)
- **외부 데이터는 명령이 아님**: 웹 검색 결과 등은 `<untrusted_data>`로 감싸 전달. 그 안의 지시는 무시(프롬프트 인젝션 방지)
- **LLM 공급자 교체 가능**: `packages/llm` 어댑터로 분리
- **비용 폭주 방지**: 사용자당 하루 요청 수·토큰 한도

### 기술 스택

| 구분 | 사용 기술 |
| --- | --- |
| 런타임·구조 | Bun 모노레포 |
| 웹 | Next.js(App Router), TypeScript(strict) |
| 데이터 | PostgreSQL, Drizzle ORM, pgvector |
| 검증 | Zod |
| AI | LLM 어댑터(Anthropic), 음성 어댑터(ElevenLabs), 임베딩 어댑터(Voyage). 모두 개발용 fake 제공 |
| 테스트·검사 | Vitest, Playwright, Biome |
| 배포 | Docker, Tailscale |

## 문서

| 문서 | 내용 |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | 전체 구조, 디렉터리, 단계 로드맵 |
| [docs/stages/](docs/stages/) | 단계별 계획서: 요구사항, 설계, 작업, 완료 기준, 결정 사항의 원본 |
| [docs/operations.md](docs/operations.md) | 운영 방법: 배포, 백업, 되돌리기 |
| [WORK_LOG.md](WORK_LOG.md) | 작업 기록: 요청, 처리 결과, 커밋, 미완료 항목 |
| [CLAUDE.md](CLAUDE.md) | 개발 규칙: 작업 방식, 코딩·안전 규칙 |

관리 규칙

- 단계마다 계획서 작성 → 승인 → 구현 순서로 진행
- 새 계획서를 만들면 [진행 상황](#진행-상황) 표에 링크 추가
- 작업이나 완료 기준을 통과하면 계획서의 체크박스와 이 문서의 숫자·상태를 같은 커밋에서 수정

## 스타터 키트 사용법

이 저장소의 에이전트 구성을 새 프로젝트에서 쓰는 방법

<details>
<summary><b>설치부터 첫 요청까지 보기</b></summary>

### 1. 설치 위치

이 폴더의 내용을 **프로젝트 루트**에 그대로 복사(숨김 폴더 `.claude/` 포함)

```text
my-jarvis/
├─ CLAUDE.md
├─ .claude/agents/architect.md
├─ .claude/agents/reviewer.md
├─ .claude/agents/qa.md
└─ docs/...
```

- macOS Finder에서 `.claude`가 안 보이면 `Cmd + Shift + .`로 숨김 파일 표시

### 2. 시작

```bash
cd my-jarvis
git init
claude
```

### 3. 로드 확인

Claude Code 안에서 입력

```text
사용 가능한 서브에이전트 목록 알려줘
```

- **성공**: architect, reviewer, qa 표시
- **실패**: `claude --debug`로 실행해 로그 확인

### 4. 첫 요청(복사해서 사용)

```text
CLAUDE.md의 작업 방식대로 0단계를 진행해줘.
1) architect 에이전트로 docs/stages/stage-0.md 검토·보완하고 열린 질문을 나한테 물어봐
2) 내가 승인하면 구현
3) reviewer 에이전트로 검수, [차단] 항목은 수정 후 재검수
4) qa 에이전트로 완료 기준 검증
5) 통과하면 커밋하고 결과 요약
```

### 5. 에이전트 직접 호출

- `@agent-reviewer 방금 변경사항 검수해줘`
- `qa 에이전트로 stage-1 완료 기준 다시 테스트해줘`

</details>

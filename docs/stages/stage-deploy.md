# Stage 배포: 내 기기에서만 접속하는 개인 서버

상태: **설계 승인(2026-12-23, 전부 추천안). T1~T3 완료, T4 진행 중(2026-12-24 실제 키로 배포하고 전용망에 연결함).** 전원 연결 시 잠자기도 껐다. 아이폰 확인도 마쳤다(AC15). 남은 것은 AC14 의 다른 PC 접속, 화면이 꺼진 지 15분 뒤 접속, 맥을 덮었다 열기다. 기능 단계와 별개라 번호를 붙이지 않는다. `[Dn]` 은 문서 끝 "외부 사실 확인"의 번호다.

## 목표 (한 문장)

이 맥의 Docker 에 Jarvis 를 띄우고, **맥이 깨어 있는 동안** 내 아이폰과 내 다른 PC 에서 HTTPS 로 접속해 쓴다.

## 전제와 한계

- 쓰는 사람은 1명이다. 기기는 아이폰과 본인 PC 이고, 둘 다 Tailscale 을 설치할 수 있다(2026-12-23 사용자 답변). 허용할 계정은 본인 Tailscale 계정 1개다.
- **맥을 덮으면 접속이 끊긴다.** 사용자는 맥을 보통 덮어서 들고 다니므로 그동안은 아이폰에서도 쓸 수 없다. 이것이 1차의 가장 큰 한계이고, 불편하면 2차로 간다.
- 맥을 재부팅하면 로그인하기 전까지 아무것도 뜨지 않는다(FileVault).

- **1차(이번 구현)** 는 이 맥의 Docker Desktop 이고 추가 비용이 없다. **2차(선택)** 는 같은 Docker 구성을 VPS 로 옮겨 항상 쓰는 것이고 월 요금이 든다 [D8].

## 범위 / 범위 밖

- 범위: 접근 제한(Host·Origin·Tailscale 사용자), `STT_PROVIDER`·`TTS_PROVIDER` 의 `off`, 아이폰 화면(홈 화면 추가, 안전 영역, 키보드), 앱 이미지와 운영용 compose, 배포·되돌리기·백업·복원 스크립트, Tailscale Serve 연결, 운영 문서
- 범위 밖: 인터넷 공개(Funnel), 집 와이파이로 직접 접속, 로그인 화면, 다른 사람과 함께 쓰기(로그인과 사용자별 데이터가 먼저 필요), CI/CD, 이미지 저장소, 모니터링 서비스, 오프라인 사용, 푸시 알림, 말하기 버튼(3단계 T3), 개발 DB 의 데이터 옮기기, 2차의 구현

## 요구사항

| # | 요구사항 |
| --- | --- |
| R1 | 같은 와이파이의 다른 기기나 인터넷에서는 접속할 수 없다. 전용망에서도 허용한 계정 1개만 화면과 API 를 쓴다. |
| R2 | 앱이 죽거나 Docker 가 다시 시작되면 저절로 뜬다. |
| R3 | 개발(`bun run dev`, 개발 DB)과 운영은 서로 영향을 주지 않는다. 다른 프로젝트의 컨테이너도 건드리지 않는다. |
| R4 | 배포가 실패하면 이전 판으로 돌아간다. 마이그레이션 전에 반드시 백업한다. |
| R5 | API 키는 이미지, 로그, git 에 들어가지 않는다. 대화 내용은 로그에 남지 않는다. |
| R6 | 접근 설정이 없으면(개발 환경) 지금처럼 이 컴퓨터에서만 열리고 기존 단계의 AC 가 그대로 통과한다. |

## 설계

### 전체 구조

```
[아이폰] [내 PC]  ── Tailscale 전용망(암호화) ──┐
[이 맥의 브라우저] ─────────────────────────────┴→ 맥: tailscale serve (HTTPS 443)
     → 127.0.0.1:3100 → [app 컨테이너 0.0.0.0:3000] → [db 컨테이너 5432, 맥에도 공개 안 함]
```

### 디렉터리·파일 구조 (신규/변경만)

```
packages/shared/src/env.schema.ts, .env.example   # 변경: STT/TTS off, APP_ORIGIN, APP_ALLOWED_LOGIN (+ test)
packages/speech/src/speech-provider.ts, apps/web/src/{lib/voice-types,server/voice,server/voice-deps}.ts   # 변경: off 처리 (+ test)
apps/web/src/server/access.ts, src/proxy.ts       # 신규: checkAccess(순수, + test)를 모든 요청에 적용
apps/web/src/server/trusted-origin.ts             # 변경: 허용 주소를 설정에서 받음 (+ test)
apps/web/src/app/manifest.ts, layout.tsx, components/viewport-height.tsx   # 홈 화면 정보, viewport, 키보드 높이
apps/web/public/{icon.svg,icon-192.png,icon-512.png,apple-touch-icon.png}          # 신규
apps/web/next.config.ts                           # 변경: 이미지 빌드 때만 standalone 출력
Dockerfile, .dockerignore, compose.prod.yml       # 신규
scripts/prod.sh                                   # 신규: init, deploy, rollback, backup, restore, schedule, status, logs, start, stop
docs/operations.md                                # 신규: 접속·업데이트·복원·분실·끄기 절차
```

새 npm 의존성은 없다. 저장소 밖 파일은 `~/Library/Application Support/Jarvis/`(권한 700)에 둔다: `prod.env`(600), `db.env`(600), `releases/<커밋>/`(소스), `backups/`.

### 접근 제한

로그인 화면을 만들지 않는다. Tailscale 이 기기와 계정을 이미 확인하고, Serve 가 `Tailscale-User-Login` 헤더로 누구인지 알려 준다 [D1]. 비밀번호를 더하면 관리할 비밀값과 공격받을 화면만 늘어난다.

```ts
// packages/shared/src/env.schema.ts — 추가
STT_PROVIDER, TTS_PROVIDER: z.enum(["elevenlabs", "fake", "off"])   // 여전히 필수. production 은 fake 만 거부
APP_ORIGIN: optionalNonEmpty(…)          // "https://<기기>.<tailnet>.ts.net" 하나. https 만, 경로·끝 슬래시 거부
APP_ALLOWED_LOGIN: optionalNonEmpty(…)   // Tailscale 로그인 이름 하나. 위와 둘 다 있거나 둘 다 없어야 함

// apps/web/src/server/access.ts
export type AccessConfig = { mode: "local" } | { mode: "tailnet"; origin: string; login: string };
export type AccessResult = { ok: true } | { ok: false; reason: "host" | "login" | "origin" };
export function checkAccess(req: { method: string; pathname: string; headers: Headers }, config: AccessConfig): AccessResult;
```

| 검사 | 설정 없음(`local`, 개발) | 설정 있음(`tailnet`, 운영) |
| --- | --- | --- |
| Host (모든 요청) | `localhost`·`127.0.0.1` | `APP_ORIGIN` 의 호스트와 정확히 같음 |
| 로그인 (모든 요청) | 없음 | `Tailscale-User-Login` 이 `APP_ALLOWED_LOGIN` 과 같음(대소문자 무시). 없으면 거부 |
| Origin (GET·HEAD 외) | 있으면 Host 와 같아야 함. 없으면 통과(기존 curl AC 유지) | 반드시 있고 `APP_ORIGIN` 과 같음 |

- 거부하면 403. API 는 `{"error":"forbidden"}`, 화면은 "이 주소나 계정으로는 열 수 없어요." 로그는 `[access] denied reason=…` 만 남긴다.
- **적용 위치**: `src/proxy.ts` 한 곳에서 화면, API, 정적 파일을 모두 거른다. API 를 새로 만들어도 빠뜨리지 않는다. 확인 버튼과 기억 삭제 API 의 `isTrustedOrigin` 은 두 번째 방어로 남기고 같은 설정을 쓴다. Next 16.5.2 의 proxy 는 항상 Node.js 에서 돈다(설치본 확인).
- **localhost 직접 접속**: 운영에서는 Host 가 `localhost`·`127.0.0.1` 인 `GET /api/health` 만 허용한다(healthcheck 용, DB 상태만 답함). 맥에서도 전용망 주소로 쓴다.
- **남는 한계**: 이 맥의 다른 프로그램과 컨테이너는 127.0.0.1:3100 으로 헤더를 꾸며 보낼 수 있다. 지금 개발 서버와 같은 수준의 위험이다. 다른 기기는 이 포트에 닿지 못한다.
- `off` 인 음성 API 는 한도 예약 전에 503 `voice_disabled`("음성 기능이 꺼져 있어요.")를 돌려준다. `STT_PROVIDER=off` 이면 화면에 말하기 버튼도 나오지 않는다(3단계 T3). 3단계 Q2 의 "`off` 없음" 결정을 바꾸는 것이므로 T1 에서 `stage-3.md` 도 고친다.

### 이미지

- **실행 환경**: 설치는 Bun, 빌드와 실행은 Node 26 이다. 지금 개발 서버도 Node 로 돌아 동작이 같다. 버전은 `package.json` 과 맞춰 고정하고 `node` 계정(root 아님)으로 실행한다.
- **standalone 출력**을 쓴다. 필요한 파일만 담겨 이미지가 작고, 실행할 때 `next.config.ts` 를 다시 읽지 않아 `.env.local` 을 찾지 않는다. 일반 `next start` 와는 맞지 않으므로 Dockerfile 이 `JARVIS_STANDALONE=1` 을 줄 때만 켠다. 모노레포라 추적 기준 폴더를 저장소 루트로 잡고 `public` 과 `.next/static` 은 따로 복사한다. Bun 이 만든 `node_modules` 에서 파일이 빠지지 않는지 T3 에서 확인했고 빠지지 않았다(이미지 430MB).
- **키 없이 빌드**: 빌드도 env 를 검증하므로 형식만 맞는 더미 값을 빌드 명령 한 줄에만 준다(`ENV`·`ARG` 로 남기지 않음). 진짜 값은 컨테이너를 켤 때 `prod.env` 에서만 들어간다.
- `.dockerignore` 로 `.env*`, `.git`, `node_modules`, `.next` 를 뺀다. 배포는 커밋을 `git archive` 로 풀어 빌드하므로 커밋하지 않은 파일은 애초에 들어가지 않는다.
- 이미지는 `jarvis-prod-app:<커밋>` 과 `jarvis-prod-migrate:<커밋>` 두 개다. 뒤의 것은 drizzle-kit 이 필요해 따로 만든다.

### 운영용 compose

```yaml
name: jarvis-prod                       # 개발용 프로젝트와 다른 이름
services:
  db:      { image: pgvector/pgvector:pg16, env_file: db.env, restart: unless-stopped, init: true, healthcheck: pg_isready }   # ports 없음
  migrate: { image: jarvis-prod-migrate:<커밋>, env_file: prod.env, profiles: [migrate], depends_on: db 가 healthy }   # prod.sh 가 한 번만 실행
  app:     { image: jarvis-prod-app:<커밋>, env_file: prod.env, restart: unless-stopped, init: true,
             ports: ["127.0.0.1:3100:3000"], depends_on: db 가 healthy, healthcheck: GET /api/health }
volumes:
  pgdata:  { name: jarvis-prod-pgdata, external: true }
```

- **포트**: 컨테이너 안에서는 0.0.0.0 으로 듣지만 맥에는 `127.0.0.1:3100` 으로만 연다. 앞의 `127.0.0.1` 을 빼면 같은 와이파이의 누구나 닿으므로 AC7 로 고정한다.
- **볼륨은 `external`** 로 두고 `init` 이 한 번 만든다. compose 는 외부 볼륨을 지우지 않으므로 `down -v` 를 잘못 실행해도 데이터가 남는다. 스크립트에는 볼륨을 지우는 명령을 넣지 않는다.
- **다시 켜질 때**: Docker 가 재시작하면 `db` 와 `app` 만 정책에 따라 뜨고 `migrate` 는 돌지 않는다. DB 연결은 첫 쿼리 때 생기므로 앱이 먼저 떠도 DB 가 준비되면 저절로 정상이 된다.
- **로그**: 컨테이너마다 10MB × 3개로 제한한다. 우리 코드는 오류 이름만 남긴다. PostgreSQL 은 `log_error_verbosity=terse` 로 값이 든 상세 줄을, `log_min_error_statement=panic` 으로 실패한 SQL 문을 뺀다.
- **`init: true`**: 두 컨테이너에 모두 켠다. DB 는 이것이 없으면 `docker exec` 로 돌리던 명령이 끊겼을 때 PostgreSQL 전체가 다시 시작한다(T3 에서 재현하고 고침).
- **키가 보이는 곳**: `docker inspect` 와 `docker compose config` 는 실행 중인 환경변수를 출력한다. 스크립트와 qa 는 이 출력을 그대로 남기지 않는다. 개발용 `docker-compose.yml` 은 고치지 않는다. 운영 DB 는 빈 상태로 시작한다.

### 배포와 되돌리기

`scripts/prod.sh deploy <커밋>` 하나로 한다.

```
사전 검사(Docker, prod.env 권한 600·필수 키 이름) → 커밋 풀기 → 이미지 2개 빌드
 → DB 백업 → migrate → app 교체 → 60초 안에 healthy 이고 새 이미지인지 확인
```

| 실패한 곳 | 결과 |
| --- | --- |
| 빌드 | DB 와 실행 중인 앱은 그대로. exit 1 |
| 백업 | 마이그레이션하지 않음. exit 1 |
| 새 설정으로 DB 켜기 | 이전 설정으로 다시 켬. app 은 그대로. exit 1 |
| 마이그레이션 | app 을 교체하지 않음. 이전 판이 계속 돎. exit 1 |
| 교체 뒤 확인 | 이전 이미지로 다시 띄우고 확인. exit 1 |

- 빌드를 백업보다 먼저 한다. 실패가 가장 잦은 단계라 DB 를 건드리기 전에 끝낸다. 빌드는 DB 에 접속하지 않는다.
- **되돌리기는 코드만** 된다(`rollback`, 이전 이미지로 교체. `migrate` 는 실행하지 않음). 마이그레이션은 되돌리지 못한다. 그래서 운영을 시작한 뒤의 마이그레이션은 이전 판도 돌 수 있게 추가만 하고, 컬럼 삭제·이름 변경은 다음 배포로 나눈다.
- 셸의 환경변수가 섞이지 않게 스크립트는 `env -i` 로 비운 환경에서 돈다. Bun 은 실행 폴더의 `.env.local` 을 자동으로 읽으므로 `bun run` 으로 부르지 않는다.
- 이미지와 소스는 최근 3개만 둔다. 이름이 `jarvis-prod-app`·`jarvis-prod-migrate` 인 것만 지우고 `docker system prune` 은 쓰지 않는다. 교체하는 몇 초 동안 접속이 끊긴다.

### 백업과 복원

- `db` 컨테이너에서 `pg_dump -Fc` 로 `backups/` 에 쓴다. 임시 이름으로 쓰고 `pg_restore -f /dev/null` 로 끝까지 읽히는지 확인한 뒤 이름을 바꾼다. 매일 백업 14개, 배포 전 백업과 복원 전 백업은 5개씩 둔다. 정리는 그 작업이 성공한 뒤에만 해서, 복원이 끝나기 전에 고른 백업을 지우거나 실패 전의 좋은 백업을 밀어내지 않는다. 배포·백업·복원은 잠금으로 겹치지 않게 한다.
- 매일 백업은 맥의 예약 작업(LaunchAgent, `prod.sh schedule on`)이 13시에 한다. 그 시각에 맥이 자고 있으면 깨어날 때 실행된다. 등록은 사용자 확인을 받는다(Q2). **한계**: DB 와 백업이 같은 맥에 있어 맥이 고장 나거나 없어지면 함께 사라진다(Q3).
- **복원**(`restore <파일>`): `jarvis-prod` 를 직접 입력해야 시작한다. 지금 DB 를 백업하고, 새 DB 에 복원해 Jarvis 의 표가 있는지 확인한 다음 두 이름을 한 번에 바꾼다. 앱이 뜨지 않으면 원래 DB 로 되돌린다. 이전 DB 는 `jarvis_old_<시각>` 으로 남기고 자동으로 지우지 않는다.

### 맥을 깨워 두기

- 지금은 전원에 꽂아도 1분 동안 쓰지 않으면 잠든다. 전원에 꽂고 **열어 둘 때만** 유휴 잠자기를 막는다. 방법은 Q1 에서 정하고 사용자 확인을 받아 바꾼다. 화면은 꺼지고 잠겨도 된다. 덮어도 깨어 있게 강제하는 설정은 쓰지 않는다. 가방 안에서 열이 나고 배터리가 닳는다.
- Docker Desktop 과 Tailscale 은 로그인할 때 자동으로 켜지게 한다(사용자 설정).

### 접속하는 기기

- **내 PC**: 운영체제에 관계없이 Tailscale 공식 앱을 설치하고 같은 계정으로 로그인한 뒤 브라우저로 `APP_ORIGIN` 주소를 연다. Tailscale 을 설치할 수 없는 기기에서는 접속할 수 없다.
- **아이폰**: 같은 방법으로 로그인하고 사파리의 공유 → "홈 화면에 추가"로 설치한다. manifest(`standalone`, `start_url: /chat`)와 180px 아이콘을 만든다.
  - **안전 영역**: `viewport-fit=cover` 와 `env(safe-area-inset-*)` 로 상단 막대와 입력창이 노치·홈 표시줄에 가리지 않게 한다. 대상은 `/`, `/chat`, `/memory`.
  - **키보드**: 화면 높이가 `100dvh` 인데 iOS 는 키보드가 올라와도 이 값을 줄이지 않는다(iPhone 17 시뮬레이터, iOS 27.3 에서 측정). `visualViewport` 의 높이와 밀린 거리를 CSS 변수로 넣어 입력창을 키보드 위에 두고, 그동안 대화 목록과 안내 줄을 숨겨 메시지 자리를 넓힌다. 입력 글자는 지금처럼 16px 이상을 유지한다. 더 작으면 iOS 가 화면을 확대한다.
  - **앱 모드 높이**: 홈 화면에서 열면 키보드를 닫은 뒤 `100dvh` 가 874px 에서 812px 로 줄어든 채 남아 아래에 빈 띠가 생겼다. `display-mode: standalone` 에서는 변하지 않는 `100lvh` 를 쓴다.
  - **한계**: 앱 모드를 가로로 눕혀 입력하면 iOS 가 키보드 높이를 실제보다 훨씬 작게(68px) 알려 줘 입력창이 가려진다. 세로로 돌려도 앱을 다시 열 때까지 남는다. 외장 키보드를 연결한 경우와 값이 같아 구분할 수 없으므로 보정하지 않는다. 가로 사파리는 주소창·탭 막대·키보드가 화면을 거의 다 차지해 입력창이 보일 자리가 없다. 입력은 세로로 한다. 실제 아이폰의 가로 입력은 아직 확인하지 않았다.
  - Tailscale 을 켜 두면 재시작 뒤에도 VPN 이 유지된다. 다른 VPN 에 연결하면 Tailscale 이 꺼지고 다시 직접 켜야 한다 [D5].
- **안 열릴 때**: VPN 이 꺼졌거나 맥이 자면 브라우저의 오류 화면이나 빈 화면이 나온다. 우리 화면이 아니라 안내 문구를 넣을 수 없다. Tailscale 이 켜졌는지, 맥이 열려 있는지 확인하고 다시 연다. 이 순서를 `docs/operations.md` 에 적는다. HTTPS 라서 나중에 말하기 버튼을 만들면 마이크도 쓸 수 있다.
- **분실**: Tailscale 관리 화면에서 그 기기를 제거하면 접속이 끊긴다. Tailscale 에 쓰는 계정도 점검한다. 제거 전까지는 잠금이 풀린 기기로 대화를 볼 수 있으므로 화면 잠금이 필수다.

### 비용

서버와 Tailscale Personal 은 $0(전기 제외) [D3], 웹 검색은 월 1,000회까지 무료(2단계 확인)다. AI 는 하루 한도 300,000토큰을 매일 다 써도 월 약 $0.9(전부 입력)~$4.5(전부 출력)다(6단계 M7 단가로 계산). 한도 300,000토큰은 짧은 대화 약 50회다. 기억이 가득 차면 약 30회로 준다(Q4). 운영 DB 가 따로라 개발 때 쓴 양은 여기에 합산되지 않는다.

### 누가 무엇을 하나

| 사용자가 직접 | 우리가(시스템 설정은 확인받은 뒤) |
| --- | --- |
| Tailscale 가입, 약관 동의, 맥·아이폰·PC 에 설치하고 같은 계정으로 로그인 | 이미지 빌드, compose 실행, 상태 확인 |
| 관리 화면: MagicDNS·HTTPS 켜기, 맥의 키 만료 끄기 | `tailscale serve --bg 3100` |
| `prod.env` 에 API 키, 주소, 로그인 이름 입력 | 값이 빈 `prod.env` 만들기(DB 비밀번호는 무작위 생성), 키 이름만 검사 |
| Docker Desktop·Tailscale 의 자동 시작 켜기 | 매일 백업 등록, 잠자기 설정 변경 |
| 아이폰 홈 화면 추가, 아이폰·PC AC 확인 | 결과 기록 |

맥의 기기 이름은 `jarvis` 처럼 개인 정보가 없는 것으로 바꾼다. 공개 인증서 기록에 남는다 [D2].

### 2차: VPS 로 옮기기 (선택, 이번에 구현하지 않음)

옮길 때는 덮은 맥과 상관없이 항상 쓸 수 있게 된다. 대신 대화와 API 키가 업체의 컴퓨터에 저장되고, 업체가 볼 가능성은 없앨 수 없다. 집에 미니 PC 를 두면 데이터는 집에 남지만 구입비가 든다.

1. **서버 준비**: 리눅스 메모리 2GB 안팎. 공인 IP 로 들어오는 포트는 업체 방화벽으로 모두 막고 SSH 도 전용망으로만 받는다. 전용망 SSH 와 업체 웹 콘솔이 되는 것을 확인한 **다음에** 22번을 막는다. 보안 업데이트는 자동 적용, 디스크 암호화는 업체 제공 범위를 확인한다.
2. **이미지**: 맥은 arm64, 서버는 amd64 일 수 있어 이미지를 복사하지 않고 서버에서 같은 커밋으로 빌드한다. 2GB 로 부족하면 맥에서 amd64 용으로 빌드해 보낸다.
3. **데이터**: 맥의 앱을 멈추고 마지막 백업 → 서버의 새 볼륨에 복원 → 건수 비교. `prod.env` 는 사용자가 옮기고 권한 600 으로 둔다.
4. **주소와 규칙**: 맥의 `serve` 를 끄고 기기 이름을 바꾼 뒤 서버에 원래 이름을 준다. 주소가 같으면 홈 화면 아이콘과 `APP_ORIGIN` 을 그대로 쓴다. 전용망에서 "내 기기 → 서버"만 허용해, 서버가 뚫려도 맥으로 건너가지 못하게 한다. 백업은 맥으로도 가져온다.

시작할 때 업체를 고르고 별도 설계 문서와 AC 를 만든다. 참고 요금은 [D8].

## 작업 분할 (각 작업은 독립 커밋)

- [x] **T1 접근 제한 + 음성 off** (의존 없음) — env, `access.ts`, `proxy.ts`, `trusted-origin` 설정화, `voice_disabled`, `.env.example`, `stage-3.md` Q2. `proxy.ts` 에서 `@jarvis/shared/env`(`server-only`)를 불러올 수 있는지 먼저 확인하고, 안 되면 `env.schema` 를 직접 쓴다.
- [x] **T2 아이폰 화면** (의존 없음) — manifest, 아이콘 3개, viewport, 안전 영역, 키보드 높이.
- [x] **T3 Docker 배포** (T1 다음, `prod.env` 의 키 필요) — 첫 단계로 standalone 이미지가 뜨는지 확인. Dockerfile, compose, `prod.sh`, 백업·복원. 주소와 로그인 이름은 예시 값으로 먼저 검증한다.
- [ ] **T4 전용망 연결 + 문서** (T2·T3 다음, Tailscale·아이폰·PC 필요) — 첫 단계로 **Serve 가 앱에 넘기는 Host 와 `X-Forwarded-*` 를 실제로 확인**한다. Host 가 전용망 이름이 아니면 멈추고 검사 방식을 다시 정한다. 잠자기·자동 시작·매일 백업 설정, `docs/operations.md`, README, `architecture.md`.

## 완료 기준 (qa가 그대로 실행)

**[아이폰]**, **[PC]** 는 사용자가 직접 한다. 실제 주소와 로그인 이름은 문서에 적지 않는다.

```bash
prod() { env LLM_PROVIDER=anthropic ANTHROPIC_API_KEY=qa-dummy-000000000000000 WEB_SEARCH_PROVIDER=tavily TAVILY_API_KEY=qa-dummy-000000000000000 \
  STT_PROVIDER=off TTS_PROVIDER=off EMBEDDING_PROVIDER=off APP_ORIGIN=https://jarvis.example.ts.net APP_ALLOWED_LOGIN=qa@example.com "$@"; }
req()  { curl -s -o /dev/null -w '%{http_code}\n' "$@"; }
B=http://127.0.0.1:3000; H='host: jarvis.example.ts.net'; L='tailscale-user-login: qa@example.com'; O='origin: https://jarvis.example.ts.net'; J='content-type: application/json'
pc()   { docker ps -q -f label=com.docker.compose.project=jarvis-prod -f label=com.docker.compose.service=$1; }
```

- [x] **AC1 env(T1)**: dev 를 끄고 `prod bun run build` → exit 0. `prod env APP_ALLOWED_LOGIN= bun run build` → exit ≠ 0, 출력에 `APP_ALLOWED_LOGIN`. `prod env STT_PROVIDER=fake bun run build` → exit ≠ 0. 단위: `APP_ORIGIN` 이 `http://…`, 끝에 `/`, 경로 포함이면 거부.
- [x] **AC2 접근 제한(T1)**: `prod bun --filter @jarvis/web start` 뒤 `req -H "$H" -H "$L" $B/chat` → 200. 로그인 헤더 없음, `other@example.com`, Host 가 `localhost:3000`·`evil.example` → 각각 403. `/_next/static/x`, `/memory` 도 로그인 헤더가 없으면 403. `req $B/api/health` → 200.
- [x] **AC3 쓰기 API(T1)**: 같은 서버의 `/api/chat`, `/api/stt`, `/api/tts`, `/api/actions/x` 에 POST, `/api/memories/x` 에 DELETE 를 `$H`·`$L` 로 보냄 → `origin` 없음과 `https://evil.example` 은 모두 403. `req -X POST -H "$H" -H "$L" -H "$O" -H "$J" -d '{}' $B/api/chat` → 400(검사 통과 후 본문 오류). 같은 헤더로 `/api/tts` 에 `{"text":"안녕"}` → 503, 본문에 `voice_disabled`, `voice_usage_daily` 그대로.
- [x] **AC4 개발 모드 회귀(T1)**: fake dev 에서 2b단계 AC2~AC7, 6단계 AC5 통과. `req -H 'host: evil.example:3000' localhost:3000/chat` → 403. `bun run lint`, `bun run typecheck`, `bun run test` exit 0, 테스트 550개보다 많음.
- [x] **AC5 화면 정보(T2)**: fake dev 의 `/manifest.webmanifest` 에 `"display":"standalone"`, `"start_url":"/chat"`. `/chat` HTML 에 `viewport-fit=cover`, `apple-touch-icon`. `file apps/web/public/*.png` → 180×180, 192×192, 512×512. 브라우저 390×844 에서 가로 스크롤 없음, 입력창 글자 16px 이상.
- [x] **AC6 이미지에 비밀값 없음(T3)**: 소스 사본의 루트와 `apps/web` 에 `QA_MARK=qa-secret-marker` 를 담은 `.env.local` 을 넣고 이미지 2개를 빌드 → `docker run --rm --user 0 --entrypoint sh <이미지> -c 'grep -rl qa-secret-marker / --exclude-dir=proc --exclude-dir=sys'` 0줄, `.env.local` 파일 0개. `docker history --no-trunc` 와 `docker image inspect` 에 `prod.env` 의 키 값 0회(값은 출력하지 않고 건수만). `docker run --rm --entrypoint id jarvis-prod-app:<커밋> -u` → `0` 이 아님.
- [x] **AC7 포트(T3)**: `docker port $(pc app)` → `3000/tcp -> 127.0.0.1:3100` 한 줄. `docker port $(pc db)` → 0줄. `curl --max-time 3 http://<맥의 와이파이 IP>:3100/api/health` → 연결 실패. `req http://127.0.0.1:3100/api/health` → 200, `req http://127.0.0.1:3100/chat` → 403.
- [x] **AC8 분리(T3)**: 배포 전후 `docker ps --format '{{.Names}} {{.ID}}'` 에서 `jarvis-prod` 가 아닌 줄이 같음. 운영이 켜진 채 `bun run dev`, `bun run build` 를 실행해도 운영 health 200. 개발 채팅 뒤 운영 DB 의 `messages` 건수 그대로. 시험용 프로젝트 이름과 시험용 외부 볼륨으로 띄워 `down -v` → 볼륨이 남음(운영 프로젝트에는 실행하지 않음).
- [x] **AC9 자동 복구(T3)**: `docker exec $(pc app) node -e 'process.kill(1)'` 뒤 30초 안에 health 200. `docker stop $(pc db)` → 503, `docker start` 로 다시 켜면 앱 재시작 없이 30초 안에 200. **사용자 확인 뒤** Docker Desktop 재시작 → 손대지 않고 2분 안에 200(다른 프로젝트 컨테이너도 함께 재시작됨).
- [x] **AC10 배포·되돌리기(T3)**: `scripts/prod.sh deploy <커밋>` exit 0, `status` 의 커밋이 같음. 빌드가 실패하는 시험 커밋 → exit ≠ 0, 실행 중인 커밋과 백업 수 그대로. health 가 500 인 시험 커밋 → exit ≠ 0, 이전 커밋으로 health 200. `rollback` → 이전 커밋. `prod.env` 를 644 로 바꾸면 거부. 시험 커밋은 main 에 넣지 않는다.
- [x] **AC11 백업·복원(T3)**: `prod.sh backup` → 파일 권한 600. 개발 DB 컨테이너의 새 DB `jarvis_restore_test` 에 복원 → `conversations`·`messages`·`memos`·`memories` 건수가 운영과 같음. 확인 뒤 그 DB 만 지움. `prod.sh restore` 에 다른 글을 입력 → 바뀐 것 없음. 백업 16번 뒤 매일 백업 14개. 배포 백업이 5개일 때 가장 오래된 것으로 복원해도 그 파일이 남음.
- [x] **AC12 로그(T3)**: `qa-log-marker` 가 든 메시지를 올바른 헤더로 보낸 뒤 `docker logs` 의 app·db 출력에 0회, `prod.env` 의 키 값 0회(건수만). 두 컨테이너의 `HostConfig.LogConfig` 가 `10m`·`3`.
- [x] **AC13 Funnel 꺼짐(T4)**: `tailscale serve status --json` 에 `127.0.0.1:3100` 이 있고 `AllowFunnel` 이 `true` 인 항목 0개. 맥 브라우저에서 전용망 주소의 `/chat` 이 열림.
- [ ] **AC14 접속(T4) [아이폰][PC]**: 맥은 전원에 꽂고 열어 둔 채 화면이 꺼진 지 15분 뒤, 아이폰은 Wi-Fi 를 끄고 Tailscale 을 켬 → 채팅 화면. "안녕" → 답이 나뉘어 나타나며 끝까지 옴. 메모 저장 → 삭제 카드의 "삭제" → "삭제했어요". PC 에서도 같은 대화가 보임. 아이폰의 Tailscale 을 끄면 열리지 않음. 맥을 덮으면 몇 분 뒤 끊기는지, 다시 열면 몇 초 만에 되는지, 그때 보이는 화면을 이 문서에 기록.
  - 2026-12-24 사용자가 실제 아이폰에서 확인: Wi-Fi 를 끄고 접속해 답을 끝까지 받음, 메모 저장과 카드로 삭제, Tailscale 을 끄면 열리지 않음.
  - 남음: 맥 화면이 꺼진 지 15분 뒤 접속, 다른 PC 에서 같은 대화, 맥을 덮었다 열기.
- [x] **AC15 아이폰 화면(T4) [아이폰]**: 홈 화면에 추가 → 아이콘과 이름 "Jarvis", 주소창 없이 `/chat` 이 열림. 입력창을 눌러도 확대되지 않고 입력창과 보내기 버튼이 키보드 위에 보임. 상단 막대와 입력창이 노치·홈 표시줄에 가리지 않음.
  - 2026-12-24 사용자가 실제 아이폰에서 확인: 홈 화면에 추가해 주소창 없이 열림, 입력창과 보내기 버튼이 키보드 위에 보임, 위쪽이 가리지 않음.
- [x] **AC16 문서(T4)**: `docs/operations.md` 에 접속, 안 열릴 때, 업데이트, 되돌리기, 복원, 분실, 끄기(serve·컨테이너·예약 작업) 절차가 있음. README 배포 행의 숫자가 이 문서의 체크박스 수와 같음. `git grep -n "\.ts\.net"` 결과가 예시 주소뿐임.

## 리스크 / 안전 고려사항

- **맥에 의존**: 덮음, 재부팅, macOS 업데이트, 인터넷 끊김이면 쓸 수 없다. 자주 불편하면 2차로 간다.
- **맥의 다른 포트**: supabase 컨테이너가 `0.0.0.0:54321·54322·54324` 로 열려 있어 전용망과 같은 와이파이의 기기에서 닿을 수 있다. 이 작업과 무관하게 이미 그런 상태이고 우리는 건드리지 않는다. 공용 와이파이를 쓴다면 그 프로젝트에서 127.0.0.1 로 바꾸는 것이 좋다.
- **Tailscale 계정**: 뺏기면 대화가 모두 보인다. 로그인에 쓰는 계정에 2단계 인증을 켠다(사용자).
- **답을 받는 중에 앱을 바꾸면**: iOS 가 연결을 끊으면 서버가 그 턴의 답을 저장하지 않는다(1단계 설계). 다시 물어야 한다. AC14 때 불편한 정도를 보고 별도 작업으로 정한다.
- **되돌리기 어려운 동작**: 복원은 이름 입력을 요구하고 이전 DB 를 남긴다. 스크립트가 지우는 것은 오래된 이미지·소스·백업뿐이며 현재 판과 직전 판은 지우지 않는다.
- **외부로 나가는 내용**: Anthropic 과 Tavily 는 지금과 같다. 의미 검색은 `off` 로 시작하므로 Voyage 로는 가지 않는다.

## 결정 사항 (2026-12-23 사용자 승인: 전부 추천안)

- **Q1 잠자기**: → 추천: **전원에 꽂았을 때 유휴 잠자기만 끔**. 열어 두면 화면이 꺼져도 접속되고, 배터리로 쓸 때는 지금과 같다. 대안: 필요할 때만 터미널에서 `caffeinate -s` 실행(설정을 바꾸지 않지만 매번 켜야 함), 그대로 두기(1분 만에 끊김).
- **Q2 매일 백업**: → 추천: **맥에 예약 작업을 등록해 하루 한 번**. 대안: 배포할 때만 백업(등록할 것이 없지만 그 사이 대화를 잃을 수 있음).
- **Q3 백업을 맥 밖에도 둘지**: → 추천: **Time Machine 이나 외장 디스크를 쓰고 있으면 백업 폴더를 포함**. 대안: iCloud Drive 에 복사(편하지만 대화가 외부에 저장됨), 맥에만 두기.
- **Q4 하루 한도**: → 추천: **300,000토큰으로 시작하고 자주 막히면 1,000,000 으로 올림**. 올리면 최대 월 약 $3(전부 입력)~$15(전부 출력)다. 대안: 처음부터 올리기.
- **Q5 운영용 API 키**: → 추천: **개발용과 따로 발급**. 문제가 생기면 그 키만 폐기한다. 대안: 지금 키를 함께 씀.
- **Q6 지금 개발 DB 의 대화·메모**: → 추천: **옮기지 않음**. 테스트 글이 대부분이다. 대안: 필요한 메모만 새 화면에서 다시 저장.

## 외부 사실 확인 (2026-12-23, 메인 세션이 확인)

| # | 결과 | 미확인 |
| --- | --- | --- |
| D1 Serve | `tailscale serve --bg <포트>` 가 전용망 HTTPS 를 127.0.0.1 로 넘기고 재부팅 뒤에도 유지. `Tailscale-User-Login` 을 넣고 들어온 같은 헤더는 지움. 백엔드는 localhost 만 들어야 함. [문서](https://tailscale.com/docs/features/tailscale-serve), [CLI](https://tailscale.com/docs/reference/tailscale-cli/serve) | 2026-12-24 실제 확인: Host 는 전용망 이름 그대로, 꾸며 보낸 로그인 헤더는 무시, 답은 나뉘어 전달됨. Funnel 을 켜지 않으면 JSON 에 `AllowFunnel` 이 없음. 처음 한 번은 인증서 발급으로 30초 넘게 걸림 |
| D2 HTTPS | 관리 화면에서 MagicDNS 와 HTTPS 를 켜야 함. 주소가 공개 인증서 기록에 남음. [문서](https://tailscale.com/kb/1153/enabling-https) | - |
| D3 요금 | Personal $0, 사용자 6명, 기기 무제한, 비상업용. [요금](https://tailscale.com/pricing) | - |
| D4 기기 | 기기 키는 기본 180일 뒤 만료, 관리 화면에서 끌 수 있음. macOS 는 Standalone 판 권장. [키](https://tailscale.com/kb/1028/key-expiry), [macOS](https://tailscale.com/docs/concepts/macos-variants) | - |
| D5 iOS VPN | 켜 두면 재시작 뒤에도 유지. 다른 VPN 에 연결하면 다시 직접 켜야 함. [문서](https://tailscale.com/docs/features/client/ios-vpn-on-demand) | 실제 아이폰의 가로 화면 키보드, 연결이 안 될 때의 화면 → T4 |
| D6 이 맥 | macOS 26.6, FileVault 켜짐, 전원 연결 때도 유휴 1분이면 잠자기. `caffeinate -s` 는 전원 연결 때만 유효 | 덮었을 때 언제 끊기는지 → AC14 |
| D7 이미지 | `node:26.13.0-slim`, `oven/bun:1.4.4`, `pgvector/pgvector:pg16` 모두 arm64·amd64 있음(`docker manifest inspect`). Docker Desktop 메모리 약 8GB | Bun `node_modules` 의 standalone 추적 → T3 |
| D8 2차 요금 | 2GB 월: AWS Lightsail $12(IPv6 전용 $10), Vultr $10~12. [Lightsail](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-bundles.html), [Vultr](https://www.vultr.com/pricing/) | 서울 리전 가격 → 2차 때 |

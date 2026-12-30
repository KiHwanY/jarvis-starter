# Stage 3: 음성 입출력

상태: **2026-12-22 사용자 승인.** Q1~Q11 은 전부 추천안으로 확정했다. `[Cn]` 은 문서 끝 "외부 사실 확인"의 번호다(2026-12-22 공식 문서 확인. 문서에서 찾지 못한 것은 "미확인"으로 표시).

## 목표 (한 문장)

채팅 화면에서 마이크 버튼을 누르고 말하면 음성이 텍스트로 바뀌어 기존 `/api/chat` 으로 전송되고, 완료된 답을 음성으로 읽어 준다.

## 범위 / 범위 밖

- 범위: `packages/speech`(STT·TTS 어댑터, 실제 공급자 1개 + fake, 읽기용 텍스트 변환), `POST /api/stt`, `POST /api/tts`, 음성 일일 사용량 제한(`voice_usage_daily`), 채팅 요청의 `inputMode` 와 음성용 시스템 프롬프트 추가분, push-to-talk 버튼(마우스·터치·키보드), 녹음·재생·취소·오류 표시, 답변별 "듣기" 버튼, Playwright E2E(Chromium, 가짜 마이크)
- 범위 밖(4단계): VAD(말 끝 자동 감지), 말로 끼어들기(barge-in), STT 중간 결과, 스트리밍 TTS·문장 단위 재생, WebSocket/WebRTC, `apps/voice`
- 범위 밖(그 외): 음성 파일 저장·다시 듣기, 화자 구분·인증, 목소리 선택 화면, 다국어, 전역 단축키, 웨이크 워드(7단계), 음성으로 위험 작업 확인하기(아래 "신뢰 수준"), TanStack Query 도입(Q11)

## 요구사항

| # | 요구사항 |
| --- | --- |
| R1 | 버튼을 누르고 있는 동안 녹음하고, 떼면 인식해서 전송한다. 짧게 누르면 녹음이 고정되고 다시 누르면 끝난다. |
| R2 | 음성으로 시작한 턴만 답을 자동으로 읽는다. 글로 시작한 턴은 "듣기"를 눌러야 읽는다. |
| R3 | 음성이 실패해도 텍스트 채팅은 그대로 쓸 수 있다. TTS 가 실패해도 답 텍스트는 남는다. |
| R4 | 음성 데이터는 서버 메모리에서만 다루고 디스크·DB·로그에 남기지 않는다. |
| R5 | STT·TTS 는 LLM 과 별도의 일일 한도로 제한한다. |
| R6 | 키 없이(fake) dev 와 `[STT 키]`·`[TTS 키]` 표시가 없는 모든 AC 가 돌아간다. |
| R7 | 녹음 중·인식 중·읽는 중 어느 때나 취소할 수 있고, 취소하면 마이크가 바로 꺼진다. |

## 설계

### 디렉터리·파일 구조 (신규/변경만)

```
packages/shared/src/env.schema.ts          # 변경: STT/TTS 공급자·키·한도 (+ env.test.ts)
packages/speech/                           # 신규 @jarvis/speech
├─ package.json, tsconfig.json, vitest.config.ts (server-only alias), test/server-only-stub.ts
├─ src/types.ts                            # SttClient, TtsClient, SpeechError, AudioFormat
├─ src/audio-format.ts                     # parseAudioFormat(contentType), matchesMagic(bytes, format) (순수, + test)
├─ src/speech-text.ts                      # toSpeechText(): 마크다운·URL 정리, 길이 제한 (순수, + test)
├─ src/http.ts                             # 두 어댑터가 함께 쓰는 fetch·오류 코드 변환
├─ src/stt/elevenlabs.ts (+ test)              # import "server-only"; fetch 어댑터 (Q1)
├─ src/stt/fake.ts (+ test)
├─ src/tts/elevenlabs.ts (+ test)              # import "server-only"; fetch 어댑터 (Q1)
├─ src/tts/fake.ts (+ test)                # 코드로 만든 WAV
├─ src/speech-provider.ts                  # import "server-only"; env 보고 선택 (서브패스 "./speech-provider")
└─ src/index.ts                            # 순수 export 만 (speech-provider, elevenlabs 제외)
packages/db/src/schema.ts                  # 변경: voice_usage_daily
packages/db/src/voice-usage.ts             # 신규, server-only: reserveStt, addSttSeconds, reserveTtsChars
packages/db/src/usage-guards.ts            # 변경: 음성 한도·수량 검증 추가 (+ test)
packages/db/src/index.ts                   # 변경: export
packages/db/migrations/0004_*.sql          # drizzle-kit generate
packages/llm/src/prompts/system.ts         # 변경: VOICE_PROMPT_SUFFIX 추가 (본문 규칙은 2b단계의 buildSystemPrompt 가 만든다)
apps/web/next.config.ts                    # 변경: transpilePackages 에 @jarvis/speech
apps/web/src/lib/chat-types.ts             # 변경: chatRequestSchema.inputMode
apps/web/src/lib/voice-types.ts            # 신규(순수): 상한 상수, 요청·응답 스키마, 고정 한국어 문구
apps/web/src/lib/voice-machine.ts          # 신규(순수): 상태 전이 리듀서 (+ test)
apps/web/src/lib/voice-session.ts          # 신규: 녹음·업로드·취소를 상태 기계에 연결. 브라우저 기능은 주입받음 (+ test)
apps/web/src/lib/draft-handoff.ts          # 신규: 새 대화의 첫 음성 턴 뒤에도 입력창에 쓰던 글을 유지 (+ test)
apps/web/src/lib/recording-format.ts       # 신규(순수): pickRecordingMimeType(isTypeSupported) (+ test)
apps/web/src/server/chat.ts                # 변경: inputMode 에 따라 system 프롬프트 선택
apps/web/src/server/read-limited-body.ts   # 신규: 상한까지만 본문 읽기 (+ test)
apps/web/src/server/voice.ts               # 신규, server-only: runStt, runTts (+ test, deps mock)
apps/web/src/server/voice-deps.ts          # 신규, server-only: DB·공급자·env 연결
apps/web/src/app/api/stt/route.ts          # 신규 (+ route.test.ts)
apps/web/src/app/api/tts/route.ts          # 신규 (+ route.test.ts)
apps/web/src/components/use-chat.ts        # 변경: 음성 전송 연결 (훅 분리는 2b단계 T3 에서 완료)
apps/web/src/components/use-voice.ts       # 신규: voice-session 을 화면에 연결, 탭 숨김·Esc 처리
apps/web/src/lib/speaker.ts                # 신규: Audio 요소 1개 재사용, unlock·speak·stop. 화면 밖에 하나만 둔다 (+ test)
apps/web/src/components/use-speaker.ts     # 신규: speaker 를 화면에 연결
apps/web/src/components/voice-button.tsx (+ .module.css)  # 신규: push-to-talk 버튼
apps/web/src/components/voice-status.tsx (+ .module.css)  # 신규: 상태·오류 문구, "취소"·"중지"
apps/web/src/components/chat-view.tsx      # 변경: 훅 사용, 마이크·중지·듣기 버튼
apps/web/playwright.config.ts, apps/web/e2e/voice.e2e.ts  # 신규 (Q10)
package.json, apps/web/package.json, .gitignore, .env.example  # 변경: test:e2e, @playwright/test, 산출물 제외, 키 이름
```

- 전송 로직은 2b단계 T3 에서 이미 `use-chat.ts` 로 옮겼다. 음성 전송도 이 훅의 `send` 를 쓴다.
- `packages/speech` 는 `docs/architecture.md` 의 디렉터리 목표에 없는 패키지다. 승인되면 T1 에서 그 목록에 한 줄 추가한다. 4단계의 `apps/voice` 도 이 패키지를 그대로 쓴다.
- 공급자 호출은 Tavily 어댑터(`packages/tools/src/search/tavily.ts`)처럼 `fetch` 로 한다. SDK 를 추가하지 않는다.

### 핵심 인터페이스/타입

```ts
// packages/speech/src/types.ts
export type AudioFormat = "webm" | "mp4" | "ogg";
export interface SttInput { audio: Uint8Array<ArrayBuffer>; format: AudioFormat; language: "ko" }
/** durationSeconds: 공급자 응답의 audio_duration_secs. 없으면 null [C2] */
export interface SttResult { text: string; durationSeconds: number | null }
export interface SttClient { readonly name: string; transcribe(input: SttInput, signal: AbortSignal): Promise<SttResult> }
export interface TtsResult { audio: Uint8Array<ArrayBuffer>; mimeType: "audio/mpeg" | "audio/wav" }
export interface TtsClient { readonly name: string; synthesize(text: string, signal: AbortSignal): Promise<TtsResult> }
export type SpeechErrorCode = "upstream" | "rate_limited" | "aborted";
export class SpeechError extends Error { readonly code: SpeechErrorCode }  // 메시지에는 코드만 (SearchError 와 같은 규칙)

// packages/speech/src/audio-format.ts
/** "audio/webm;codecs=opus" → "webm". 허용 목록(audio/webm, audio/mp4, audio/ogg) 밖이면 null. */
export function parseAudioFormat(contentType: string | null): AudioFormat | null;
/** webm: 1A 45 DF A3 / mp4: 4바이트째부터 "ftyp" / ogg: "OggS". */
export function matchesMagic(bytes: Uint8Array, format: AudioFormat): boolean;

// packages/speech/src/speech-text.ts
export const MAX_SPEECH_CHARS = 500;                       // 붙는 안내 문구까지 포함한 최종 길이 (Q6)
export function toSpeechText(markdown: string, maxChars?: number): { text: string; truncated: boolean };

// packages/speech/src/speech-provider.ts — 키는 이 모듈에서만 읽는다
export function getSttClient(): SttClient;
export function getTtsClient(): TtsClient;

// packages/shared/src/env.schema.ts — 추가 (Q1·Q2 추천안 기준)
STT_PROVIDER: z.enum(["elevenlabs", "fake"]),                  // 필수, 기본값 없음. production 에서 fake 거부
TTS_PROVIDER: z.enum(["elevenlabs", "fake"]),                  // 위와 같음
ELEVENLABS_API_KEY: optionalNonEmpty(z.string().min(20)),  // 둘 중 하나라도 elevenlabs 면 필수
STT_MODEL, TTS_MODEL: optionalNonEmpty(z.string().min(1)), // 없으면 scribe_v3, eleven_v4_turbo [C1·C3]
TTS_VOICE_ID: optionalNonEmpty(z.string().regex(/^[A-Za-z0-9]+$/)),  // TTS_PROVIDER=elevenlabs 면 필수. URL 경로에 들어가므로 영숫자만
VOICE_DAILY_STT_REQUEST_LIMIT: 양의 정수, 기본 100          // 한도 3개는 emptyAsDefault 사용 (Q7)
VOICE_DAILY_STT_SECOND_LIMIT:  양의 정수, 기본 1800
VOICE_DAILY_TTS_CHAR_LIMIT:    양의 정수, 기본 10000

// packages/db/src/voice-usage.ts — 날짜는 kstDay() 재사용
export function reserveStt(userId: string, limits: { requests: number; seconds: number }, at?: Date): Promise<{ ok: boolean }>;
export function addSttSeconds(userId: string, seconds: number, at?: Date): Promise<void>;
export function reserveTtsChars(userId: string, chars: number, limit: number, at?: Date): Promise<{ ok: boolean }>;

// apps/web/src/lib/voice-types.ts
export const MAX_RECORDING_MS = 60_000, MIN_RECORDING_MS = 500, HOLD_THRESHOLD_MS = 300;
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const ttsRequestSchema = z.object({ text: z.string().trim().min(1).max(20_000) });
export const sttResponseSchema = z.object({ text: z.string().min(1).max(4000) });

// apps/web/src/lib/chat-types.ts — 기존 필드 유지, 선택 필드 하나 추가
inputMode: z.enum(["text", "voice"]).optional()            // 없으면 text. 기존 요청과 호환
```

### API

| | `POST /api/stt` | `POST /api/tts` |
| --- | --- | --- |
| 요청 | 본문 = 음성 바이트 그대로, `Content-Type: audio/webm·mp4·ogg`(`;codecs=` 허용) | `Content-Type: application/json`, `{"text": "<답변 원문>"}` |
| 성공 | 200 `{"text":"지금 몇 시야"}` | 200, 본문 = 음성 바이트, `Content-Type: audio/mpeg`(fake 는 `audio/wav`) |
| 마감(본문 읽기, 공급자 호출 각각) | 20초 | 20초 |

공통: `runtime = "nodejs"`, `Cache-Control: no-store`. 오류는 `{"error": code, "message": "<고정 한국어 문구>"}` 이며 공급자 원문은 넣지 않는다.

| HTTP | error | 경우 |
| --- | --- | --- |
| 400 | `invalid_request` | 빈 본문, 스키마 위반, 읽을 글자가 남지 않는 텍스트 |
| 413 | `audio_too_large` | `Content-Length` 또는 실제로 읽은 바이트가 2 MiB 초과(넘는 즉시 읽기 중단) |
| 415 | `unsupported_media` | 허용 목록 밖 타입, 선언한 타입과 앞부분 바이트 불일치, `/api/tts` 에 JSON 아닌 타입 |
| 422 | `no_speech` | 인식 결과가 공백뿐 |
| 429 | `daily_limit_exceeded` | 음성 일일 한도 초과(공급자 호출 0회) |
| 502 / 503 / 504 | `upstream` / `rate_limited` / `timeout` | 공급자 오류 / 공급자 429 / 20초 초과 |
| 500 | `internal` | DB 등 서버 오류 |

- **STT 본문을 multipart 가 아닌 원본 바이트로 받는 이유**: 읽으면서 바로 크기를 끊을 수 있다. 또 `audio/*` 와 `application/json` 은 다른 사이트에서 보낼 때 브라우저가 사전 요청(preflight)을 하므로, 로그인이 없는 지금 다른 웹 페이지가 몰래 호출해 비용을 쓰는 것을 막는다. 그래서 두 라우트 모두 `Content-Type` 을 반드시 검사한다.
- **TTS 가 메시지 id 가 아니라 텍스트를 받는 이유**: id 방식은 `done` 이벤트와 DB 조회 함수를 바꿔야 한다. 지금은 단일 사용자이고 글자 한도가 있어 이득이 작다. 로그인을 도입할 때 다시 검토한다.
- 공급자로 보내는 STT 요청의 파일 이름은 서버가 형식에 맞춰 만든다(클라이언트 값 사용 안 함). 언어는 `ko` 로 고정한다.
- **ElevenLabs 호출** [C2·C3]: 인증은 두 API 모두 `xi-api-key` 헤더. STT 는 `POST https://api.elevenlabs.io/v1/speech-to-text`(multipart: `file`, `model_id`, `language_code=ko`, `tag_audio_events=false`). 마지막 값을 끄지 않으면 웃음소리 같은 표시가 글에 섞여 그대로 전송될 수 있다. TTS 는 `POST https://api.elevenlabs.io/v1/text-to-speech/{TTS_VOICE_ID}?output_format=mp3_44100_128`(JSON: `text`, `model_id`).

### fake 동작

- **STT fake**: 기본 결과는 `지금 몇 시야`, `durationSeconds: 3`. 부작용이 없고 툴 경로까지 확인할 수 있는 문장이다. 본문에 ASCII `FAKE_STT:` 가 있으면 그 뒤 전체를 UTF-8 결과로 쓴다. curl 로 원하는 문장이나 빈 결과를 만들기 위한 것이다.
- **TTS fake**: 440Hz 사인파 WAV(16kHz, mono, PCM16). 길이는 글자 수 × 60ms, 최소 0.5초·최대 3초.
- 둘 다 production 에서는 env 검증이 거부한다.

### 데이터 흐름

```
[누름] 재생 중이면 정지 → AudioPlayer.unlock() → getUserMedia({ audio: true })
      → MediaRecorder(mimeType = pickRecordingMimeType(), audioBitsPerSecond: 32_000)
[뗌/다시 누름/60초] recorder.stop() → 모든 track.stop() → Blob
      0.5초 미만이거나 0바이트 → 업로드하지 않고 안내
      → POST /api/stt
         타입 검사 415 → 크기 413·빈 본문 400 → 앞부분 바이트 415
         → reserveStt 429 → transcribe(20초) → addSttSeconds(올림한 초, null 이면 60)
         → trim, 4000자 절단 → 비면 422
      → useChat.sendMessage(text, { inputMode: "voice" }) → POST /api/chat (기존 경로 그대로)
         runChat: system = buildSystemPrompt({ now, inputMode: "voice", actions })
      → done 이벤트를 받은 경우에만 전체 답 텍스트로 POST /api/tts
         toSpeechText → reserveTtsChars(변환 후 글자 수) 429 → synthesize(20초)
      → Blob URL 재생 → 끝나거나 멈추면 대기 상태
```

- 답이 `error` 로 끝났거나 취소됐으면 읽지 않는다.
- 사용자가 입력창에 쓰던 글은 음성 전송 때 지우지 않는다.
- 사용량은 1단계와 같은 원칙이다. 공급자를 부르기 전에 예약하고, 실패·취소해도 예약은 돌려주지 않는다. 사용한 초는 예약과 같은 날짜에 더한다. 공급자 호출이 마감이나 취소로 끝나면 과금됐을 수 있으므로 60초로 센다.
- 마지막으로 재생한 답 1개의 음성만 브라우저 메모리에 둔다. 같은 답을 다시 들을 때 비용이 들지 않는다. 새 음성으로 바뀌거나 화면을 떠나면 `URL.revokeObjectURL` 한다.
- **4단계 확장 지점**: 어댑터에 스트리밍 메서드를 나중에 추가할 수 있고, `toSpeechText` 와 상태 기계는 그대로 쓴다. 3단계에서는 미리 만들지 않는다.

### 읽기용 텍스트 변환 (`toSpeechText`)

| 입력 | 읽는 내용 |
| --- | --- |
| 코드 블록 | "코드는 화면에서 확인해 주세요." |
| 인라인 코드, 굵게, 기울임, 제목, 목록, 인용 기호 | 기호를 빼고 글자만 |
| `[이름](https://…)` | 이름 |
| 그냥 적힌 `https://…` | "링크" (연속되면 한 번) |
| 표 | 구분선은 버리고 칸은 쉼표로 이음 |
| HTML 태그, 이모지, 제어문자 | 제거 |
| 태그·연기 지시로 읽힐 수 있는 모양(`<break/>`, `[laughs]`) | 코드 안에 있어도 `<` 뒤를 띄우고 대괄호를 뗀다(음성 모델이 지시로 해석하지 않게) |
| 변환 후 500자 초과 | 안내 문구 자리를 뺀 길이 안의 마지막 문장 끝에서 자르고 "나머지는 화면에서 확인해 주세요."를 붙임. 문장 끝이 없으면 글자 수로 자름 |

변환은 서버에서만 한다. 클라이언트가 한도를 건너뛸 수 없다. 화면에 보이는 답은 바꾸지 않는다. SSML 은 쓰지 않으므로 답 안의 태그가 음성 명령으로 해석될 일이 없다.

`VOICE_PROMPT_SUFFIX`: "이번 메시지는 음성 인식 결과라 잘못 들은 단어가 있을 수 있다. 뜻이 분명하지 않으면 도구를 쓰기 전에 되묻는다. 답은 소리 내어 읽으므로 3문장 이내로, 마크다운·표·코드 없이 쓴다. 출처는 사이트 이름을 말하고 URL 은 맨 끝에 적는다."

### DB 스키마 변경

- `voice_usage_daily`: `user_id uuid NOT NULL REFERENCES users(id)`, `day date NOT NULL`(KST), `stt_request_count int NOT NULL default 0`, `stt_seconds int NOT NULL default 0`, `tts_chars int NOT NULL default 0`, PK `(user_id, day)`.
- `llm_usage_daily` 는 바꾸지 않는다. 단위(초·글자)가 토큰과 달라 섞으면 한도의 뜻이 흐려진다.
- `reserveStt`: `reserveRequest` 와 같은 단일 UPSERT. 요청 수와 초가 모두 한도 미만일 때만 +1.
- `reserveTtsChars`: `tts_chars + n <= limit` 일 때만 더하는 단일 UPSERT. 그날 첫 INSERT 는 조건을 거치지 않으므로 `n > limit` 를 먼저 거절한다.
- `messages` 에 음성 여부를 저장하지 않는다. 음성 파일 컬럼도 없다.
- `drizzle-kit generate` 로 0004 를 만들어 커밋하고 `push` 는 쓰지 않는다.

## 화면 동작과 오류 상태

### 상태 기계 (`voice-machine.ts`, 순수 리듀서)

```
말하기(voice-machine): idle → requesting(권한) → recording(hold | locked) → transcribing → answering → idle
읽기(speaker):         idle → loading → playing → idle
어느 상태든 취소 → idle,  실패 → idle + 오류 문구
```

| 상태 | 버튼 | 상태 문구(`role="status"`) |
| --- | --- | --- |
| idle | "누르고 말하기" | 없음 |
| requesting | 비활성 모양 | "마이크 권한을 확인하고 있어요" |
| recording | 강조, 경과 초 표시 | "듣고 있어요", 10초 남으면 "10초 뒤 자동으로 끝나요" |
| transcribing | 비활성 + "취소" | "음성을 글로 바꾸고 있어요" |
| answering | 비활성 + "중지" | 기존 "응답 중…" 표시 사용 |
| 읽기 loading, playing | 누르면 멈추고 새 녹음 시작, "읽기 중지" 별도 | "답을 읽고 있어요" |

- **읽기를 나눈 이유**(T4 에서 변경): 새 대화는 첫 답 직후 화면이 `/chat/{id}` 로 새로 만들어진다. 읽기 상태를 화면 안에 두면 그때 끊기므로 모듈에 하나만 두고 대화 id 로 잇는다. 다른 대화로 가거나 대화 화면을 떠나면 멈춘다. `TTS_PROVIDER=off` 이면 읽지 않고 "듣기"도 표시하지 않는다.
- **누르고 있기와 짧게 누르기(Q4)**: 300ms 이상 누르다 떼면 전송한다. 300ms 미만이면 고정 모드가 되어 다시 누를 때 전송한다.
- 권한 창이 떠 있는 동안 300ms 넘게 누르다 뗐으면 녹음을 시작하지 않고 "권한을 허용했으면 다시 눌러 주세요"를 보여준다. 늦게 받은 스트림은 바로 끈다.
- **키보드**: 버튼에 포커스를 두고 Space 또는 Enter 를 누르면 마우스와 같다. 키 반복 입력은 무시한다. Esc 는 녹음·인식·읽기를 취소한다. 입력창과 충돌하는 전역 단축키는 두지 않는다.
- 스크린리더가 누름 이벤트 없이 클릭만 보내면 고정 모드로 처리한다. 버튼에는 `aria-label` 과 `aria-pressed` 를 두고, 색만으로 상태를 구분하지 않는다. 경과 초는 낭독하지 않는다.
- 터치는 `touch-action: none` 과 `setPointerCapture` 로 스크롤·길게 누르기 메뉴와 충돌하지 않게 한다.
- `pointercancel`, 탭 숨김, 버튼 포커스 잃음(누르고 있는 중), 화면 이동 → 녹음을 버리고 마이크를 끈다. 의도하지 않은 음성이 전송되지 않게 한다.
- 녹음·인식 중에는 입력창에 글을 쓸 수 있지만 보내지는 못한다. 답 두 개가 겹치지 않게 하려는 것이고, "취소"하면 바로 보낼 수 있다.
- 녹음 중에 브라우저에서 마이크를 끄거나 장치가 뽑히면 그때까지의 녹음을 버리고 "마이크가 꺼져서 보내지 않았어요."를 보여준다. 끄려던 말이 전송되지 않게 한다.
- 새 대화의 "중지"는 대화 id 를 받은 뒤에 나온다. 그 전에 끊으면 다음 글이 다른 대화로 저장된다.
- `STT_PROVIDER=off` 이면 말하기 버튼과 녹음 안내 문구를 표시하지 않는다(T3 에서 추가. 눌러도 503 이므로).
- 텍스트 턴 응답 중에는 마이크 버튼을 비활성화한다. "중지"는 텍스트·음성 턴 모두에서 `/api/chat` 요청을 끊는다. 부분 답은 화면에만 남고 저장되지 않는다(1단계 Q9). 이미 저장된 메모는 되돌리지 않는다.

### 자동재생

`HTMLAudioElement` 하나를 계속 쓴다. 버튼을 누를 때와 뗄 때(사용자 동작 안에서) 무음 WAV 를 한 번 재생해 잠금을 푼다 [C8]. 답 재생에서 `play()` 가 `NotAllowedError` 로 거절되면 오류로 다루지 않고 "답변이 준비됐어요. 듣기를 눌러 주세요"를 표시한다. 이때 받은 음성을 그대로 쓰며 다시 요청하지 않는다.

### 오류 문구

| 경우 | 화면 |
| --- | --- |
| `mediaDevices` 또는 `MediaRecorder` 없음, 지원 녹음 형식 없음 | 마이크 버튼 비활성 + "이 브라우저에서는 음성 입력을 쓸 수 없어요. 글로 입력해 주세요." |
| HTTPS·localhost 가 아님(`isSecureContext` false) | 비활성 + "보안 연결(HTTPS)에서만 마이크를 쓸 수 있어요." |
| `NotAllowedError` | "마이크 권한이 꺼져 있어요. 브라우저나 휴대폰 설정에서 이 사이트의 마이크를 허용해 주세요." |
| `NotFoundError` / `NotReadableError` | "마이크를 찾지 못했어요." / "다른 앱이 마이크를 쓰고 있는지 확인해 주세요." |
| 0.5초 미만 | "너무 짧아요. 조금 더 길게 말해 주세요." |
| `no_speech` | "말소리를 알아듣지 못했어요. 다시 말해 주세요." |
| STT 429 | "오늘 음성 사용 한도를 모두 사용했어요. 글로는 계속 쓸 수 있어요." |
| TTS 실패·429 | 답은 그대로 두고 "답을 읽지 못했어요." / 한도 문구. "듣기"는 남김 |

첫 사용 전부터 버튼 옆에 "녹음은 음성 인식 서비스로 전송되고 Jarvis 에는 저장되지 않아요."를 표시한다. 읽어 주는 목소리가 AI 음성이라는 표시도 "듣기" 버튼 설명에 넣는다 [C6].

### 녹음 형식

`pickRecordingMimeType` 은 `audio/webm;codecs=opus` → `audio/mp4` → `audio/ogg;codecs=opus` 순서로 `MediaRecorder.isTypeSupported` 를 확인하고, 모두 아니면 `null`(미지원)을 돌려준다. 업로드 타입은 요청한 값이 아니라 `recorder.mimeType` 을 쓴다. 브라우저 이름으로 분기하지 않는다. 서버에서 형식을 변환하지 않는다(ffmpeg 의존성 없음) [C2·C7].

### 신뢰 수준

- 음성에서 나온 텍스트는 사용자가 직접 쓴 메시지와 같은 `user` 메시지로 다룬다. `<untrusted_data>` 로 감싸지 않는다. 감싸면 사용자의 요청까지 무시하게 된다.
- 다만 오인식이나 주변 사람·TV 소리가 섞일 수 있어 글보다 확실하지 않다. 현재 확인 없이 실행되는 부작용 있는 툴은 `save_memo` 와 `create_event`(둘 다 로컬 DB 에 추가만 함)이고, 인식 결과가 항상 화면의 사용자 말풍선에 보이므로 허용한다.
- `requiresConfirmation: true` 인 툴(`delete_memo`, `delete_event`)은 확인 카드만 만들고, 사용자가 화면의 버튼을 눌러야 실행된다(2b단계). **음성 "응"만으로는 실행하지 않는다.**

## 작업 분할 (각 작업은 반나절 이내, 독립 커밋)

- [x] **T1 `@jarvis/speech` + env** (의존 없음) — 타입, `audio-format`, `speech-text`, fake 2개, elevenlabs 어댑터 2개(fetch mock: 인증 헤더, 비-2xx·스키마 불일치 → 코드만, abort 전파, 오류 문자열에 키 없음), `speech-provider.ts`, env 키와 테스트, `.env.example`, `architecture.md` 디렉터리 한 줄. 한도 초과 응답 형식은 문서에서 찾지 못했으므로(C5) 어댑터는 429 만 `rate_limited`, 나머지 비-2xx 는 `upstream` 으로 처리한다.
- [x] **T2 사용량 + API** (T1 다음) — `voice_usage_daily`·0004, `voice-usage.ts`, `read-limited-body.ts`, `voice.ts`, `/api/stt`, `/api/tts`, `inputMode` 와 `VOICE_PROMPT_SUFFIX`. 테스트: 오류 표의 각 상태 코드, 429 때 공급자 호출 0회, 초가 null 이면 60 합산, `inputMode` 가 없으면 system 이 기존과 같음.
- [x] **T3 말하기 UI** (T2 다음) — `use-chat.ts` 에 음성 전송 연결(분리는 2b단계에서 완료), `voice-machine`·`recording-format` 테스트, `use-voice.ts` 녹음·업로드·취소, `voice-button.tsx`, 오류 문구, "중지" 버튼. 끝나면 말한 내용이 글로 전송되고 답은 글로 보인다.
- [x] **T4 읽어 주기 + E2E** (T3 다음) — `speaker.ts`, 자동 읽기, "듣기"·"읽기 중지", 자동재생 거절 처리, Playwright 설정과 시나리오 12개, README 로드맵·실행 방법 갱신. C8 의 Safari 미확인 항목은 AC14 에서 실제로 확인한다.

## 완료 기준 (qa가 그대로 실행)

사전 조건: 2단계 사전 조건 + `.env.local` 에 `STT_PROVIDER=fake`, `TTS_PROVIDER=fake`. `bun install && bun run db:up && bun run db:migrate`, 별도 터미널 `bun run dev`. `psql` 은 `docker compose --env-file .env.local exec db psql -U jarvis -d jarvis -tAc`.
임시 파일은 `D=$(mktemp -d)` 아래에 만든다. `printf '\x1a\x45\xdf\xa3FAKE_STT:우유 사기 메모해줘' > $D/memo.webm`, `printf '\x1a\x45\xdf\xa3FAKE_STT:  ' > $D/empty.webm`, `printf '\x1a\x45\xdf\xa3' > $D/default.webm`.
STT 요청 형식: `curl -s -w '\n%{http_code}\n' -X POST localhost:3000/api/stt -H 'content-type: audio/webm;codecs=opus' --data-binary @$D/default.webm`.
비용 표시: **[STT 키]**, **[TTS 키]**, **[LLM 키]** 만 실제 호출이다. 단가는 STT $0.20/시간, TTS $0.04/1,000자이며 AC12~AC14 의 음성 비용은 $0.1 미만이다(계산값). 나머지는 키 없이 실행한다.

- [x] **AC1 STT(fake)**: `default.webm` → 200, `{"text":"지금 몇 시야"}`. `memo.webm` → 200, `{"text":"우유 사기 메모해줘"}`. `empty.webm` → 422 `"error":"no_speech"`.
- [x] **AC2 업로드 검증**: (a) `content-type: text/plain` → 415. (b) `default.webm` 을 `audio/mp4` 로 → 415. (c) 빈 파일 → 400. (d) `head -c 2097153 /dev/zero > $D/big.webm` → 413. (e) (d)를 `-H 'transfer-encoding: chunked'` 로 → 413. (a)~(e) 전후로 `psql "select coalesce(sum(stt_request_count),0) from voice_usage_daily"` 값이 같음.
- [x] **AC3 TTS(fake)**: `curl -s -o $D/a.wav -w '%{http_code} %{content_type}' -X POST localhost:3000/api/tts -H 'content-type: application/json' -d '{"text":"안녕하세요"}'` → `200 audio/wav`, `head -c 4 $D/a.wav` = `RIFF`. `{"text":""}` → 400. `{"text":"---"}` → 400. `content-type: text/plain` → 415.
- [x] **AC4 읽기 변환(단위)**: `bun run test` 에서 통과. `**굵게** [네이버](https://naver.com) https://a.b/c` → `굵게 네이버 링크`. 코드 블록 → 안내 문구만. 2,000자 입력 → 결과 500자 이하, `나머지는 화면에서 확인해 주세요.` 로 끝나고 `truncated: true`.
- [x] **AC5 사용량(fake)**: 오늘 행 `psql "select stt_request_count, stt_seconds, tts_chars from voice_usage_daily where day=(now() at time zone 'Asia/Seoul')::date"` 기록(없으면 0) → AC1 `default.webm` 1회와 `안녕하세요` TTS 1회 → 각각 +1, +3, +5. `llm_usage_daily` 는 변화 없음.
- [x] **AC6 일일 한도(fake)**: dev 를 `VOICE_DAILY_STT_REQUEST_LIMIT=1 VOICE_DAILY_TTS_CHAR_LIMIT=1 bun run dev` 로 재시작(오늘 STT 1회 이상 사용한 상태) → `/api/stt`, `/api/tts` 모두 429 `daily_limit_exceeded` + 한국어 `message`. 같은 상태에서 `/api/chat` 은 200. 단위 테스트 "429 시 공급자 호출 0회" 통과. 확인 후 원래대로 재시작.
- [x] **AC7 env 검증**: `STT_PROVIDER=elevenlabs ELEVENLABS_API_KEY= bun run build` → exit ≠ 0, 출력에 `ELEVENLABS_API_KEY`. `TTS_PROVIDER=elevenlabs TTS_VOICE_ID= bun run build` → exit ≠ 0, 출력에 `TTS_VOICE_ID`. `STT_PROVIDER= bun run build` → exit ≠ 0, 출력에 `STT_PROVIDER`. `TTS_PROVIDER=fake bun run build` → exit ≠ 0, 출력에 `TTS_PROVIDER`.
- [x] **AC8 키 비노출**: 가짜 키 `ELEVENLABS_API_KEY=sk-qa-marker-5d1f8b3a7c9e2046` 와 `STT_PROVIDER=elevenlabs TTS_PROVIDER=elevenlabs TTS_VOICE_ID=qa0000`(LLM·검색도 형식만 맞는 실제 공급자 설정)로 `bun run build` exit 0 → `grep -r "sk-qa-marker" apps/web/.next/static` 0줄. 같은 설정의 dev 에서 AC1·AC3 요청 → 502 `upstream`, 응답과 dev 로그에 `sk-qa-marker` 0회.
- [x] **AC9 음성 비저장**: `memo.webm` 전송 후 dev 로그에 `우유 사기`·`FAKE_STT` 0회. `\d messages`, `\d voice_usage_daily` 에 `bytea` 컬럼 없음. `grep -rnE "writeFile|createWriteStream" apps/web/src packages/speech/src` 0줄.
- [x] **AC10 E2E(fake)**: dev 를 끄고 `bun run test:e2e` → exit 0, 아래 12개 통과. (1) 1초 누르고 떼기 → 사용자 말풍선 `지금 몇 시야`, 시간 툴 칩 완료, 답 표시, `/api/tts` 200, "답을 읽고 있어요" 표시 후 사라짐. (2) 버튼에 포커스하고 Space 1초 → (1)과 같은 전송. (3) 짧게 눌러 고정 → 1초 뒤 다시 누르면 전송. (4) 녹음 중 Esc → `/api/stt` 요청 0회, 모든 마이크 트랙 `readyState` 가 `ended`. (5) `getUserMedia` 를 `NotAllowedError` 로 대체 → 권한 문구, 글 전송은 정상. (6) `MediaRecorder` 제거 → 마이크 버튼 비활성과 미지원 문구. (7) 답 재생의 `play()` 를 `NotAllowedError` 로 대체 → "듣기" 안내, 복구 후 누르면 재생되고 `/api/tts` 요청은 총 1회. 그 밖에 (8) 글 턴은 읽지 않고 "듣기"로만 읽음, (9) 쓰던 글 유지, (10) 중지한 턴 뒤 보낸 글이 되살아나지 않음, (11) 녹음 중 화면 이동 때 마이크 꺼짐, (12) 읽는 중 새로 녹음도 확인한다.
- [x] **AC11 글 턴 회귀(fake)**: (2026-12-30 통과. 글 턴과 "듣기"는 E2E 8번) 글로 "안녕" 전송 → `/api/tts` 요청 0회. "듣기" 클릭 → 요청 1회와 재생. 1단계 AC2~AC4, 2단계 AC1~AC3 재실행 통과.
- [ ] **AC12 실제 STT [STT 키]**: macOS 에서 `say -v Yuna -o $D/s.aiff "내일 오전에 우유 사기 메모해줘"`(Yuna 음성 필요) → `afconvert -f mp4f -d aac $D/s.aiff $D/s.mp4` → `content-type: audio/mp4` 로 3회 전송 → 3회 모두 200, `text` 에 `우유` 와 `메모` 포함. 3회 미만이면 한국어 정확도 문제로 보고 Q1 의 STT 대안으로 바꿀지 사용자에게 묻는다. 이어서 `say -v Yuna -o $D/q.aiff "[[slnc 3000]]"` 로 만든 무음 3초를 3회 전송하고 결과를 기록. 422 가 3회 미만이면 리스크 "무음 오인식"의 대응을 넣고 재검증.
- [ ] **AC13 실제 TTS [TTS 키]**: `{"text":"오늘 서울은 맑고 기온은 3도예요."}` → `200 audio/mpeg`, 10초 이내, `afinfo $D/a.mp3` 의 estimated duration 이 1초 이상. 사람이 듣고 문장이 끝까지 읽히는지 확인.
- [ ] **AC14 전체 음성 대화 [STT 키][TTS 키][LLM 키]**: Chrome 과 Safari 에서 각각 실제 마이크로 "지금 몇 시야?" 2회 → 4회 모두 `get_current_time` 칩, 답 음성이 추가 클릭 없이 재생(Safari 가 막으면 "듣기" 안내가 나오면 통과로 하고 기록). 버튼을 뗀 때부터 소리가 날 때까지의 시간을 기록하고 **중앙값 10초 이하**. 두 브라우저의 `recorder.mimeType` 도 기록.
- [x] **AC15 공통**: `bun run lint`, `bun run typecheck` exit 0. `bun run test` exit 0, 테스트 199개 이상(2단계 169개 + 30). `\d voice_usage_daily` 에 위 컬럼 존재, `db:migrate` 재실행 exit 0. `git status --porcelain` 에 Playwright 산출물 없음.

## 리스크 / 안전 고려사항

- **프라이버시**: 음성과 답변 텍스트가 외부 공급자로 나간다. Jarvis 는 음성을 저장하지 않지만 ElevenLabs 는 기본으로 기록을 남기고(`enable_logging` 기본 true), 끄는 옵션은 기업 고객 전용이다. 보관 기간과 학습 사용 여부는 확인한 페이지에 없었다 [C4]. 실제 키를 넣기 전에 사용자가 계정의 데이터 설정과 개인정보 처리방침을 확인한다. 인식된 글은 기존 메시지처럼 DB 에 남는다. 로그에는 상태 코드·바이트 수·걸린 시간만 남기고 인식 결과는 남기지 않는다.
- **비용**: 녹음 60초 제한은 클라이언트가 지키는 값이라 우회할 수 있다. 2 MiB 안에도 낮은 음질이면 1시간 안팎이 들어갈 수 있다. 요청 수와 초를 함께 제한하고, 실제 초를 합산해 한도를 넘으면 다음 요청부터 막는다. 진행 중이던 요청만큼은 초과할 수 있다(1단계 토큰 한도와 같은 트레이드오프). 공급자가 실제 길이를 돌려주므로 긴 파일도 제대로 센다(응답에 없을 때만 60초로 센다). 하루 한도를 모두 쓰면 STT $0.10 + TTS $0.40 = 약 $0.50 이다.
- **무음 오인식**: 일부 STT 모델은 무음에서 없는 문장을 만든다. 그대로 전송되면 LLM 비용이 들고 엉뚱한 답이 나온다. 0.5초 미만 차단으로 줄이고 AC12 로 측정한다. 부족하면 클라이언트에서 최대 음량이 기준 미만인 녹음을 버린다(말 끝 감지인 VAD 와는 다르다).
- **오인식 전송**: 바로 전송하므로 잘못 들은 내용으로 메모가 저장될 수 있다. 말풍선과 툴 칩에 내용이 보이고, 음성용 프롬프트가 애매하면 되묻게 한다. 일정도 마찬가지다. 메모·일정 삭제는 잘못 들어도 확인 카드가 뜨는 데서 끝난다.
- **녹음이 켜진 채 남음**: 모든 종료 경로(전송·취소·오류·탭 숨김·화면 이동)에서 트랙을 끈다. AC10(4)로 검증한다.
- **중지한 요청이 다음 턴에 섞임**: 중지해도 사용자 메시지는 저장돼 있고, 처음에는 답이 없는 메시지를 다음 메시지와 합쳐 LLM 에 넘겨, 중지한 요청이 다음 말과 함께 실행될 수 있었다. 2026-12-24 에 고쳤다: `buildContext` 가 합치지 않고 사이에 `[답변이 중단된 요청]` 표시를 넣고, 시스템 프롬프트가 "다시 부탁하거나 고쳐 말할 때만 처리한다"고 설명한다. 오류로 끝난 턴도 같다. 중지하기 전에 이미 저장된 메모·일정은 되돌리지 않는다. 실제 모델(개발 환경, 2026-12-24)로 확인: 중지 후 다른 말 12회 모두 앞 요청을 실행하거나 언급하지 않았고, "다시 해줘"(저장 전·후)와 "아니, 4시로"도 각 1회 맞게 처리했다. 같은 상황도 답은 매번 달라질 수 있다.
- **스피커 소리 재녹음**: 녹음을 시작할 때 재생을 먼저 멈춘다. 버튼으로만 일어나며 말로 끼어드는 기능(4단계)이 아니다.
- **키 노출**: `ELEVENLABS_API_KEY` 는 `speech-provider.ts` 에서만 읽는다. fetch 오류 객체와 공급자 응답 본문은 로그·응답에 넣지 않는다(AC8).
- **빌드 환경**: production 은 fake 를 거부하므로 앞으로 빌드에는 LLM·검색 키와 함께 `ELEVENLABS_API_KEY`·`TTS_VOICE_ID`(형식만 맞으면 됨)가 필요하다(음성을 `off` 로 두면 필요 없음). 1·2단계의 build AC 를 다시 돌릴 때도 `STT_PROVIDER`, `TTS_PROVIDER` 를 함께 준다. 기존 `.env.local` 에는 새 필수 줄 2개를 추가해야 dev 가 뜬다.
- **공급자 모델 종료**: 음성 모델은 교체가 잦다(OpenAI 는 TTS 모델을 공지 약 3개월 뒤 종료). 모델 이름을 env 로 바꿀 수 있게 하고, 공급자 교체는 어댑터 파일 추가로 끝나게 한다.
- **지연**: STT → LLM → TTS 를 차례로 기다리므로 느리다. 3단계는 측정만 하고(AC14), 1.5초 목표는 4단계 스트리밍에서 다룬다.
- **되돌리기 어려운 동작**: 메모·일정 삭제는 화면 버튼으로만 실행된다(2b단계). 결제·PC 조작은 없다. 외부 전송은 사용자가 버튼을 누른 녹음과 읽을 답변뿐이다. E2E 가 만든 대화는 자동으로 지우지 않는다(Q10).

## 결정 사항 (2026-12-22 사용자 승인: 전부 추천안)

- **Q1 STT·TTS 공급자**: → 추천: **둘 다 ElevenLabs**(STT `scribe_v3`, TTS `eleven_v4_turbo`). 키 하나로 두 기능을 쓰고, 둘 다 한국어를 지원하며, STT 응답에 오디오 길이가 있어 비용을 정확히 셀 수 있다. 실시간 STT 모델도 있어 4단계로 이어진다. 약점: 한국어 STT 정확도 등급이 "Good"(단어 오류율 10~20%, v2 기준)이고, 무료 플랜은 상업적 사용이 안 된다. 초안의 OpenAI 는 TTS 전용 모델이 전부 **2027-01-06 종료**되고 후속 모델은 Realtime API 로만 쓸 수 있어([종료 공지](https://developers.openai.com/api/docs/deprecations.md)) 제외했다. 대안:
  - STT 만 OpenAI `gpt-transcribe`($0.0045/분) + TTS ElevenLabs. 키 2개. 한국어 지원은 확인한 문서에 명시되지 않음.
  - STT 만 Deepgram Nova-3(녹음 파일 $0.0043~0.0052/분, 한국어 명시) + TTS ElevenLabs. 키 2개.
  - TTS 만 Google Cloud Chirp 3 HD(한국어 음성 30개, 월 100만 자 무료, 이후 $30/100만 자). 무료량이 가장 크지만 결제 계정이 필수이고, API 키 인증이 문서에 없어 OAuth 토큰 처리가 필요하다.
  - 브라우저 내장 음성: 무료지만 브라우저마다 품질이 다르고 서버에서 제한·테스트하기 어렵다.
- **Q2 `STT_PROVIDER`·`TTS_PROVIDER` 를 필수 값으로 둘지**: → 추천: **기본값 없는 필수 값 2개, `off` 없음**(2026-12-23 변경: 음성 키 없이 배포할 수 있게 `off` 를 추가했다. 여전히 필수 값이고, `off` 면 음성 API 가 503 `voice_disabled` 를 돌려준다. [stage-deploy.md](stage-deploy.md) T1). 2단계 Q2 와 같은 규칙이고 fake 가 실수로 쓰이지 않는다. 대안: `off` 를 허용하면 음성 없이 production 빌드를 할 수 있지만 화면·API 분기가 늘어난다.
- **Q3 인식 결과를 바로 보낼지**: → 추천: **바로 전송**. "말하면 음성으로 답함"이라는 목표에 맞고, 되돌리기 어려운 삭제는 화면 버튼으로 따로 확인받는다(2b단계). 대안: 입력창에 채우고 확인 후 전송(오인식에 안전하지만 매번 한 번 더 눌러야 함).
- **Q4 버튼 방식**: → 추천: **누르고 있기 + 짧게 누르면 고정**. 길게 누르기 어려운 사용자와 스크린리더도 쓸 수 있다. 대안: 누르고 있기만(단순하지만 접근성이 낮음), 토글만(단순하지만 끄는 것을 잊기 쉬움).
- **Q5 자동으로 읽을 범위**: → 추천: **음성으로 시작한 턴만**, 나머지는 "듣기" 버튼. 조용히 글로 쓸 때 소리가 나지 않고 비용도 준다. 대안: 모든 답 자동 읽기, 켜고 끄는 설정 추가.
- **Q6 길이 상한**: → 추천: **녹음 60초, 업로드 2 MiB, 읽기 500자**. 비서에게 하는 요청에 충분하고 500자를 넘는 답은 화면으로 보는 편이 빠르다. 대안: 녹음 120초·읽기 1,000자(비용과 대기 시간 증가).
- **Q7 음성 일일 한도**: → 추천: **LLM 과 별도로 STT 100회·1,800초, TTS 10,000자**. 음성 한도를 다 써도 글은 쓸 수 있다. 모두 쓰면 하루 약 $0.50(STT $0.10, TTS $0.40)이다. 무료 플랜은 월 STT 4.5시간, TTS 약 20,000자(Turbo 계열)라서 500자 답 40개 정도면 TTS 가 먼저 끝난다. 대안: LLM 요청 수에 합산(테이블이 필요 없지만 실제 비용과 맞지 않음).
- **Q8 음성 파일 저장**: → 추천: **저장하지 않음**. 민감한 정보이고 지금 쓸 곳이 없다. 대안: 디버깅용으로 짧게 보관(동의·삭제 절차가 필요).
- **Q9 음성 턴의 답변 형식**: → 추천: **`inputMode: "voice"` 일 때 짧게, 마크다운 없이 답하도록 프롬프트를 추가**. 대안: 프롬프트는 그대로 두고 읽을 때만 변환(긴 답이 중간에 잘리는 일이 잦아짐).
- **Q10 Playwright 범위**: → 추천: **포함하되 Chromium 만, 음성 시나리오만(처음 7개, T4 에서 12개)**. 녹음·권한·키보드는 단위 테스트로 확인하기 어렵다. 실행 인자는 `--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream` [C9]. 전용 포트 3211(2026-12-24 변경: 3100 은 운영 컨테이너가 씀) 에서 공급자를 모두 fake 로 고정한 dev 를 새로 띄우고 기존 서버는 재사용하지 않는다(실제 키 호출 방지). 한도 env 는 크게 준다. DB 는 개발 DB 를 쓰므로 실행마다 대화가 남고, 음성·LLM 사용량도 개발용 사용량에 쌓인다(음성 인식 약 9건). Safari 는 AC14 에서 손으로 확인한다. 파일 이름은 Vitest 가 집어 가지 않도록 `*.e2e.ts` 로 한다. 대안: E2E 전용 DB 추가(깨끗하지만 준비 절차 증가), 이번에는 수동 확인만.
- **Q11 TanStack Query**: 1단계 Q8 에서 3단계에 재검토하기로 했다. → 추천: **이번에도 도입하지 않음**. 음성 흐름은 순서가 있는 1회성 요청이라 캐시할 서버 상태가 없다. 대안: 지금 도입해 두 요청을 mutation 으로 관리.

## 외부 사실 확인 (2026-12-22, 공식 문서 기준)

| # | 결과 | 미확인 |
| --- | --- | --- |
| C1 STT 모델 | ElevenLabs `scribe_v3` 권장. 한국어(kor) 지원, 정확도 등급 "Good"(WER 10~20%, v2 기준). $0.20/시간, 무음도 과금. [모델](https://elevenlabs.io/docs/overview/models), [STT](https://elevenlabs.io/docs/overview/capabilities/speech-to-text), [가격](https://elevenlabs.io/pricing/api) | v3 의 한국어 등급, 무음에서 없는 문장을 만드는지 → AC12 |
| C2 STT API | `file`·`model_id` 사용, `language_code` 는 ISO-639-1/3. webm·mp4·ogg 허용, 최대 5GB, 최소 100ms. 응답에 `text`, `audio_duration_secs`. [API](https://elevenlabs.io/docs/api-reference/speech-to-text/convert) | `tag_audio_events` 기본값 → 항상 `false` 로 보냄 |
| C3 TTS | `eleven_v4_turbo` 한국어(ko) 지원, $0.04/1,000자. `output_format` 기본 `mp3_44100_128`. [API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert) | `eleven_v4_turbo` 의 입력 상한(다른 모델은 5,000자 이상), 무료 플랜 API 에서 쓸 수 있는 목소리 ID(Voice Library 목소리는 불가) → 키 발급 때 사용자가 계정에서 확인해 `TTS_VOICE_ID` 에 넣음 |
| C4 보관·학습 | 무보관(`enable_logging=false`)은 기업 고객 전용 | 보관 기간, 학습 사용 여부 |
| C5 한도 | 무료 플랜도 API 사용 가능, 상업적 사용은 유료 플랜만. 무료 STT 동시 요청 8개 | 한도 초과·크레딧 부족 오류 형식, 지출 한도 설정 |
| C6 AI 음성 고지 | 확인한 ElevenLabs 페이지에는 규정 없음. OpenAI 는 고지를 요구하므로 공급자를 바꿔도 되게 표시를 유지 | ElevenLabs 이용 정책 전문 |
| C7 녹음 형식 | Safari 는 처음에 MP4(AAC)만 지원했고 18.4 부터 WebM(Opus)도 지원. `MediaRecorder` 는 2021-04 부터 주요 브라우저 공통 지원. [WebKit 18.4](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/), [MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder) | Safari 가 `audioBitsPerSecond` 를 따르는지(60초가 2 MiB 를 넘으려면 약 280kbps 여야 하므로 영향 작음) |
| C8 자동재생 | 사용자 동작으로 인정: `keydown`(Esc 제외), 마우스 `pointerdown`, 터치는 `pointerup`·`touchend`. 터치의 `pointerdown` 은 인정되지 않으므로 **뗄 때도** 잠금 해제를 부르는 설계가 필요하다. [MDN](https://developer.mozilla.org/en-US/docs/Web/Security/User_activation), [Chrome](https://developer.chrome.com/blog/autoplay) | Safari 에서 한 번 재생한 `Audio` 요소를 나중에 다시 쓸 수 있는지 → AC14 |
| C9 Playwright | `@playwright/test` 1.66.1. Node 22·24·26 지원(현재 26.13). `microphone` 권한 있음. [소개](https://playwright.dev/docs/intro) | 가짜 마이크 플래그, WebKit 가짜 마이크 → T4 첫 단계에서 Chromium 으로 시험 |
| C10 Next 16.5.2 | 설치된 문서에서 Route Handler 본문 제한을 찾지 못함(10MB 제한은 proxy 를 쓸 때만이고 이 프로젝트에는 없음). 같은 `distDir` 로 `next dev` 2개는 잠금 파일 때문에 불가 → AC10 은 기존 dev 를 끄고 실행 | 실제 2 MiB 업로드 → AC2 |
| C11 대안 | Q1 에 정리. Anthropic 문서 검색에서 STT/TTS API 는 나오지 않음 | 네이버 클로바의 가격·API(제품 페이지에 없음) |

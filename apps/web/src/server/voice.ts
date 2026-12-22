import "server-only";
import {
  matchesMagic,
  parseAudioFormat,
  SpeechError,
  type SttClient,
  type SttResult,
  type TtsClient,
  toSpeechText,
} from "@jarvis/speech";
import { MAX_MESSAGE_CHARS } from "../lib/chat-types";
import {
  MAX_AUDIO_BYTES,
  MAX_RECORDING_MS,
  ttsRequestSchema,
  VOICE_ERROR_MESSAGES,
  type VoiceErrorCode,
} from "../lib/voice-types";
import { isJsonRequest } from "./is-json";
import { readLimitedBody } from "./read-limited-body";

/** 음성 라우트가 쓰는 외부 의존성. 테스트에서는 mock 으로 바꾼다. */
export interface VoiceDeps {
  userId: string;
  limits: { stt: { requests: number; seconds: number }; ttsChars: number };
  /** 설정에서 껐으면(off) null. */
  getSttClient(): SttClient | null;
  getTtsClient(): TtsClient | null;
  reserveStt(
    userId: string,
    limits: { requests: number; seconds: number },
    at?: Date,
  ): Promise<{ ok: boolean }>;
  addSttSeconds(userId: string, seconds: number, at?: Date): Promise<void>;
  reserveTtsChars(
    userId: string,
    chars: number,
    limit: number,
    at?: Date,
  ): Promise<{ ok: boolean }>;
  now(): Date;
  log(line: string): void;
  /** 본문 읽기와 공급자 호출 각각의 마감. 기본 20초. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;
/** 20,000자 텍스트의 JSON 이 넉넉히 들어가는 크기(한글은 글자당 3바이트, 이스케이프 여유 포함). */
const MAX_TTS_BODY_BYTES = 128 * 1024;
const NO_STORE = { "Cache-Control": "no-store" } as const;

const STATUS: Record<VoiceErrorCode, number> = {
  invalid_request: 400,
  audio_too_large: 413,
  unsupported_media: 415,
  no_speech: 422,
  daily_limit_exceeded: 429,
  internal: 500,
  upstream: 502,
  rate_limited: 503,
  voice_disabled: 503,
  timeout: 504,
};

export function voiceErrorResponse(code: VoiceErrorCode): Response {
  return Response.json(
    { error: code, message: VOICE_ERROR_MESSAGES[code] },
    { status: STATUS[code], headers: NO_STORE },
  );
}

/** 처리를 멈추고 정해진 오류로 응답한다. */
class VoiceFailure extends Error {
  readonly code: VoiceErrorCode;
  /** 클라이언트가 먼저 끊었는지. 로그에서 공급자 장애와 구분한다. */
  readonly aborted: boolean;

  constructor(code: VoiceErrorCode, aborted = false) {
    super(code);
    this.name = "VoiceFailure";
    this.code = code;
    this.aborted = aborted;
  }
}

/**
 * 마감이 있는 신호로 work 를 실행한다. 마감에 걸려 실패하면 timeout.
 * 클라이언트가 먼저 끊은 경우는 응답을 받을 곳이 없으므로 upstream 으로 뭉뚱그린다.
 */
async function withDeadline<T>(
  request: Request,
  deps: VoiceDeps,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const deadline = AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    return await work(AbortSignal.any([request.signal, deadline]));
  } catch (error) {
    if (request.signal.aborted) throw new VoiceFailure("upstream", true);
    if (deadline.aborted) throw new VoiceFailure("timeout");
    if (error instanceof SpeechError) {
      throw new VoiceFailure(
        error.code === "rate_limited" ? "rate_limited" : "upstream",
      );
    }
    throw error;
  }
}

/** 예상한 실패는 고정 문구로, 나머지는 500 으로 바꾼다. 로그에는 코드·이름·시간만 남긴다. */
async function respond(
  name: "stt" | "tts",
  deps: VoiceDeps,
  handle: () => Promise<Response>,
): Promise<Response> {
  const startedAt = Date.now();
  let code: VoiceErrorCode;
  let detail = "";
  try {
    const response = await handle();
    deps.log(`[${name}] ok ${Date.now() - startedAt}ms`);
    return response;
  } catch (error) {
    if (error instanceof VoiceFailure) {
      code = error.code;
      if (error.aborted) detail = " (aborted)";
    } else {
      code = "internal";
      detail = ` (${error instanceof Error ? error.name : "unknown"})`;
    }
  }
  deps.log(`[${name}] ${code}${detail} ${Date.now() - startedAt}ms`);
  return voiceErrorResponse(code);
}

/** 인식 결과를 채팅 메시지로 보낼 수 있는 길이로 맞춘다. */
function toTranscript(raw: string): string {
  return raw
    .trim()
    .slice(0, MAX_MESSAGE_CHARS)
    .replace(/[\uD800-\uDBFF]$/, "") // 잘린 서로게이트 쌍의 앞쪽
    .trim();
}

/** POST /api/stt: 음성 바이트 → {"text"}. 음성과 인식 결과는 저장하거나 로그에 남기지 않는다(Q8). */
export function runStt(request: Request, deps: VoiceDeps): Promise<Response> {
  return respond("stt", deps, async () => {
    const client = deps.getSttClient();
    if (client === null) throw new VoiceFailure("voice_disabled");
    // Content-Type 검사는 다른 사이트의 몰래 호출(사전 요청 없는 POST)도 막는다.
    const format = parseAudioFormat(request.headers.get("content-type"));
    if (format === null) throw new VoiceFailure("unsupported_media");
    const body = await withDeadline(request, deps, (signal) =>
      readLimitedBody(request, MAX_AUDIO_BYTES, signal),
    );
    if (!body.ok) throw new VoiceFailure("audio_too_large");
    if (body.bytes.length === 0) throw new VoiceFailure("invalid_request");
    if (!matchesMagic(body.bytes, format)) {
      throw new VoiceFailure("unsupported_media");
    }

    const reservedAt = deps.now();
    const reserved = await deps.reserveStt(
      deps.userId,
      deps.limits.stt,
      reservedAt,
    );
    if (!reserved.ok) throw new VoiceFailure("daily_limit_exceeded");

    // 길이를 모르면 녹음 상한만큼 쓴 것으로 센다.
    const addSeconds = (seconds: number | null) =>
      deps.addSttSeconds(
        deps.userId,
        Math.ceil(seconds ?? MAX_RECORDING_MS / 1000),
        reservedAt,
      );
    let result: SttResult;
    try {
      result = await withDeadline(request, deps, (signal) =>
        client.transcribe(
          { audio: body.bytes, format, language: "ko" },
          signal,
        ),
      );
    } catch (error) {
      // 중간에 끊은 요청도 공급자가 과금할 수 있다. 세지 않으면 긴 파일로 초 한도를 피할 수 있다.
      if (
        error instanceof VoiceFailure &&
        (error.aborted || error.code === "timeout")
      ) {
        await addSeconds(null);
      }
      throw error;
    }
    await addSeconds(result.durationSeconds);
    const text = toTranscript(result.text);
    if (text === "") throw new VoiceFailure("no_speech");
    return Response.json({ text }, { headers: NO_STORE });
  });
}

function parseTtsBody(bytes: Uint8Array): string {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new VoiceFailure("invalid_request"); // JSON 이 아닌 본문
  }
  const parsed = ttsRequestSchema.safeParse(raw);
  if (!parsed.success) throw new VoiceFailure("invalid_request");
  return parsed.data.text;
}

/** POST /api/tts: 답변 원문 → 음성 바이트. 읽기용 변환과 길이 제한은 여기(서버)에서만 한다. */
export function runTts(request: Request, deps: VoiceDeps): Promise<Response> {
  return respond("tts", deps, async () => {
    const client = deps.getTtsClient();
    if (client === null) throw new VoiceFailure("voice_disabled");
    if (!isJsonRequest(request)) {
      throw new VoiceFailure("unsupported_media");
    }
    const body = await withDeadline(request, deps, (signal) =>
      readLimitedBody(request, MAX_TTS_BODY_BYTES, signal),
    );
    if (!body.ok) throw new VoiceFailure("invalid_request");
    const { text } = toSpeechText(parseTtsBody(body.bytes));
    if (text === "") throw new VoiceFailure("invalid_request");

    const reserved = await deps.reserveTtsChars(
      deps.userId,
      text.length,
      deps.limits.ttsChars,
      deps.now(),
    );
    if (!reserved.ok) throw new VoiceFailure("daily_limit_exceeded");

    const { audio, mimeType } = await withDeadline(request, deps, (signal) =>
      client.synthesize(text, signal),
    );
    return new Response(audio, {
      headers: { ...NO_STORE, "Content-Type": mimeType },
    });
  });
}

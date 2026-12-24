import { z } from "zod";
import { MAX_MESSAGE_CHARS } from "./chat-types";

/** 녹음·업로드 상한(Q6). 녹음 길이는 클라이언트가, 바이트 수는 서버가 지킨다. */
export const MAX_RECORDING_MS = 60_000;
export const MIN_RECORDING_MS = 500;
/** 이보다 짧게 누르면 녹음 고정 모드(Q4). */
export const HOLD_THRESHOLD_MS = 300;
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

/** 읽을 답변 원문의 상한. 실제로 읽는 길이는 서버가 훨씬 짧게 자른다. */
export const MAX_TTS_INPUT_CHARS = 20_000;

/** POST /api/tts 요청 본문. text 는 답변 원문이고, 읽기용 변환은 서버가 한다. */
export const ttsRequestSchema = z.object({
  text: z.string().trim().min(1).max(MAX_TTS_INPUT_CHARS),
});

/** POST /api/stt 성공 응답. */
export const sttResponseSchema = z.object({
  text: z.string().min(1).max(MAX_MESSAGE_CHARS),
});

export const voiceErrorCodeSchema = z.enum([
  "invalid_request",
  "audio_too_large",
  "unsupported_media",
  "no_speech",
  "daily_limit_exceeded",
  "upstream",
  "rate_limited",
  "timeout",
  "voice_disabled",
  "internal",
]);
export type VoiceErrorCode = z.infer<typeof voiceErrorCodeSchema>;

/** /api/stt, /api/tts 공통 오류 응답. */
export const voiceErrorResponseSchema = z.object({
  error: voiceErrorCodeSchema,
  message: z.string(),
});

/** 사용자에게 보여줄 고정 문구. 공급자 원문은 절대 담지 않는다. */
export const VOICE_ERROR_MESSAGES: Record<VoiceErrorCode, string> = {
  invalid_request: "요청을 처리할 수 없어요. 다시 시도해 주세요.",
  audio_too_large: "녹음이 너무 커요. 조금 더 짧게 말해 주세요.",
  unsupported_media: "이 녹음 형식은 지원하지 않아요.",
  no_speech: "말소리를 알아듣지 못했어요. 다시 말해 주세요.",
  daily_limit_exceeded:
    "오늘 음성 사용 한도를 모두 사용했어요. 글로는 계속 쓸 수 있어요.",
  upstream: "음성 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
  rate_limited: "지금 요청이 많아요. 잠시 후 다시 시도해 주세요.",
  timeout: "음성 처리가 너무 오래 걸려 중단했어요. 다시 시도해 주세요.",
  voice_disabled: "음성 기능이 꺼져 있어요.",
  internal: "음성 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
};

export type AudioFormat = "webm" | "mp4" | "ogg";

export interface SttInput {
  audio: Uint8Array<ArrayBuffer>;
  format: AudioFormat;
  language: "ko";
}

export interface SttResult {
  text: string;
  /** 공급자가 알려 준 오디오 길이(초). 응답에 없으면 null. */
  durationSeconds: number | null;
}

export interface SttClient {
  readonly name: string;
  transcribe(input: SttInput, signal: AbortSignal): Promise<SttResult>;
}

export interface TtsResult {
  audio: Uint8Array<ArrayBuffer>;
  mimeType: "audio/mpeg" | "audio/wav";
}

export interface TtsClient {
  readonly name: string;
  synthesize(text: string, signal: AbortSignal): Promise<TtsResult>;
}

export type SpeechErrorCode = "upstream" | "rate_limited" | "aborted";

/** 음성 공급자 실패. 메시지에는 코드만 넣는다(키·응답 원문·인식 결과 금지). */
export class SpeechError extends Error {
  readonly code: SpeechErrorCode;

  constructor(code: SpeechErrorCode) {
    super(`speech failed: ${code}`);
    this.name = "SpeechError";
    this.code = code;
  }
}

import "server-only";
import { z } from "zod";
import { ELEVENLABS_API_URL, fetchSpeech } from "../http";
import { SpeechError, type SttClient } from "../types";

export const ELEVENLABS_STT_URL = `${ELEVENLABS_API_URL}/speech-to-text`;
export const DEFAULT_STT_MODEL = "scribe_v3";

/** 필요한 필드만 검증한다. 나머지 필드(단어별 시각 등)는 무시한다. */
const responseSchema = z.object({
  text: z.string(),
  audio_duration_secs: z.number().nonnegative().nullish(),
});

export interface ElevenLabsSttOptions {
  apiKey: string;
  /** 없으면 어댑터 기본 모델. */
  model?: string | undefined;
  /** 테스트용 주입. 기본은 전역 fetch. */
  fetch?: typeof fetch;
}

/** ElevenLabs 음성 인식 어댑터. 실패는 SpeechError 코드로만 알린다. */
export function createElevenLabsSttClient({
  apiKey,
  model = DEFAULT_STT_MODEL,
  fetch: fetchImpl = fetch,
}: ElevenLabsSttOptions): SttClient {
  return {
    name: "elevenlabs",
    async transcribe({ audio, format, language }, signal) {
      const form = new FormData();
      form.set("model_id", model);
      form.set("language_code", language);
      // "(웃음)" 같은 표시가 사용자 메시지에 섞이지 않게 한다.
      form.set("tag_audio_events", "false");
      form.set(
        "file",
        new Blob([audio], { type: `audio/${format}` }),
        `audio.${format}`,
      );
      const body = await fetchSpeech<unknown>(
        fetchImpl,
        ELEVENLABS_STT_URL,
        { method: "POST", headers: { "xi-api-key": apiKey }, body: form },
        signal,
        (response) => response.json(),
      );
      const parsed = responseSchema.safeParse(body);
      if (!parsed.success) throw new SpeechError("upstream");
      return {
        text: parsed.data.text,
        durationSeconds: parsed.data.audio_duration_secs ?? null,
      };
    },
  };
}

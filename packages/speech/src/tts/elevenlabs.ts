import "server-only";
import { ELEVENLABS_API_URL, fetchSpeech } from "../http";
import { SpeechError, type TtsClient } from "../types";

export const DEFAULT_TTS_MODEL = "eleven_v4_turbo";

export interface ElevenLabsTtsOptions {
  apiKey: string;
  voiceId: string;
  /** 없으면 어댑터 기본 모델. */
  model?: string | undefined;
  /** 테스트용 주입. 기본은 전역 fetch. */
  fetch?: typeof fetch;
}

/** ElevenLabs 음성 합성 어댑터(전체를 한 번에 받음). 실패는 SpeechError 코드로만 알린다. */
export function createElevenLabsTtsClient({
  apiKey,
  voiceId,
  model = DEFAULT_TTS_MODEL,
  fetch: fetchImpl = fetch,
}: ElevenLabsTtsOptions): TtsClient {
  const url = `${ELEVENLABS_API_URL}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`;
  return {
    name: "elevenlabs",
    async synthesize(text, signal) {
      const { audio, contentType } = await fetchSpeech(
        fetchImpl,
        url,
        {
          method: "POST",
          headers: { "content-type": "application/json", "xi-api-key": apiKey },
          body: JSON.stringify({ text, model_id: model }),
        },
        signal,
        async (response) => ({
          audio: new Uint8Array(await response.arrayBuffer()),
          contentType: response.headers.get("content-type") ?? "",
        }),
      );
      if (audio.length === 0 || !/^audio\/mpeg\b/i.test(contentType)) {
        throw new SpeechError("upstream");
      }
      return { audio, mimeType: "audio/mpeg" };
    },
  };
}

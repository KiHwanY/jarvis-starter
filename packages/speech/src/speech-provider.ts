import "server-only";
import { env } from "@jarvis/shared/env";
import { createElevenLabsSttClient } from "./stt/elevenlabs";
import { createFakeSttClient } from "./stt/fake";
import { createElevenLabsTtsClient } from "./tts/elevenlabs";
import { createFakeTtsClient } from "./tts/fake";
import type { SttClient, TtsClient } from "./types";

let cachedStt: SttClient | undefined;
let cachedTts: TtsClient | undefined;

/** env 검증(superRefine)이 이미 막지만 타입상 한 번 더 확인한다. 값은 메시지에 넣지 않는다. */
function required(value: string | undefined, key: string): string {
  if (value === undefined) throw new Error(`${key} is required`);
  return value;
}

/** env.STT_PROVIDER 에 따라 1회 만든다. off 면 null. ELEVENLABS_API_KEY 는 이 모듈에서만 읽는다. */
export function getSttClient(): SttClient | null {
  if (env.STT_PROVIDER === "off") return null;
  cachedStt ??=
    env.STT_PROVIDER === "fake"
      ? createFakeSttClient()
      : createElevenLabsSttClient({
          apiKey: required(env.ELEVENLABS_API_KEY, "ELEVENLABS_API_KEY"),
          model: env.STT_MODEL,
        });
  return cachedStt;
}

/** env.TTS_PROVIDER 에 따라 1회 만든다. off 면 null. */
export function getTtsClient(): TtsClient | null {
  if (env.TTS_PROVIDER === "off") return null;
  cachedTts ??=
    env.TTS_PROVIDER === "fake"
      ? createFakeTtsClient()
      : createElevenLabsTtsClient({
          apiKey: required(env.ELEVENLABS_API_KEY, "ELEVENLABS_API_KEY"),
          voiceId: required(env.TTS_VOICE_ID, "TTS_VOICE_ID"),
          model: env.TTS_MODEL,
        });
  return cachedTts;
}

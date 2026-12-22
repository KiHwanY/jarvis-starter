import "server-only";
import {
  addSttSeconds,
  getCurrentUserId,
  reserveStt,
  reserveTtsChars,
} from "@jarvis/db";
import { env } from "@jarvis/shared/env";
import { getSttClient, getTtsClient } from "@jarvis/speech/speech-provider";
import type { VoiceDeps } from "./voice";

/** 실제 DB·음성 공급자로 연결된 runStt·runTts 의존성. */
export function createVoiceDeps(): VoiceDeps {
  return {
    userId: getCurrentUserId(),
    limits: {
      stt: {
        requests: env.VOICE_DAILY_STT_REQUEST_LIMIT,
        seconds: env.VOICE_DAILY_STT_SECOND_LIMIT,
      },
      ttsChars: env.VOICE_DAILY_TTS_CHAR_LIMIT,
    },
    getSttClient,
    getTtsClient,
    reserveStt,
    addSttSeconds,
    reserveTtsChars,
    now: () => new Date(),
    // 로그에는 코드·시간만 남긴다(키·음성·인식 결과·업스트림 원문 금지).
    log: (line) => console.info(line),
  };
}

import { SpeechError, type SttClient } from "../types";

/** 부작용이 없고 툴 경로까지 확인할 수 있는 문장. */
export const FAKE_STT_TEXT = "지금 몇 시야";
export const FAKE_STT_SECONDS = 3;
/** 본문에 이 표시가 있으면 그 뒤 전체를 인식 결과로 쓴다(curl 로 원하는 문장을 만들기 위함). */
export const FAKE_STT_MARKER = "FAKE_STT:";

/** 키 없이 쓰는 결정적 음성 인식(개발·qa·테스트용). production 에서는 env 검증이 막는다. */
export function createFakeSttClient(): SttClient {
  return {
    name: "fake",
    async transcribe({ audio }, signal) {
      if (signal.aborted) throw new SpeechError("aborted");
      const content = new TextDecoder().decode(audio);
      const at = content.indexOf(FAKE_STT_MARKER);
      return {
        text:
          at === -1
            ? FAKE_STT_TEXT
            : content.slice(at + FAKE_STT_MARKER.length),
        durationSeconds: FAKE_STT_SECONDS,
      };
    },
  };
}

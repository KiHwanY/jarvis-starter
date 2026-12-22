// 순수 export 만 둔다. 키를 읽는 공급자 선택은 별도 서브패스("./speech-provider", server-only).
export { matchesMagic, parseAudioFormat } from "./audio-format";
export {
  CODE_NOTICE,
  MAX_SPEECH_CHARS,
  TRUNCATED_NOTICE,
  toSpeechText,
} from "./speech-text";
export {
  createFakeSttClient,
  FAKE_STT_MARKER,
  FAKE_STT_SECONDS,
  FAKE_STT_TEXT,
} from "./stt/fake";
export { createFakeTtsClient } from "./tts/fake";
export * from "./types";

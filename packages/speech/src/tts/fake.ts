import { SpeechError, type TtsClient } from "../types";

const SAMPLE_RATE = 16_000;
const HEADER_BYTES = 44;
const TONE_HZ = 440;
const AMPLITUDE = 0.2 * 0x7fff;

/** 글자 수 × 60ms, 최소 0.5초·최대 3초. */
export function fakeSpeechMs(text: string): number {
  return Math.min(3000, Math.max(500, text.length * 60));
}

/** 440Hz 사인파 WAV(16kHz, mono, PCM16). */
function createToneWav(durationMs: number): Uint8Array<ArrayBuffer> {
  const samples = Math.round((SAMPLE_RATE * durationMs) / 1000);
  const dataBytes = samples * 2;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, HEADER_BYTES - 8 + dataBytes, true);
  writeAscii(8, "WAVEfmt ");
  view.setUint32(16, 16, true); // fmt 청크 크기
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true); // 초당 바이트
  view.setUint16(32, 2, true); // 샘플당 바이트
  view.setUint16(34, 16, true); // 샘플당 비트
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples; i++) {
    const value = Math.sin((2 * Math.PI * TONE_HZ * i) / SAMPLE_RATE);
    view.setInt16(HEADER_BYTES + i * 2, Math.round(value * AMPLITUDE), true);
  }
  return new Uint8Array(buffer);
}

/** 키 없이 쓰는 결정적 음성 합성(개발·qa·테스트용). production 에서는 env 검증이 막는다. */
export function createFakeTtsClient(): TtsClient {
  return {
    name: "fake",
    async synthesize(text, signal) {
      if (signal.aborted) throw new SpeechError("aborted");
      return {
        audio: createToneWav(fakeSpeechMs(text)),
        mimeType: "audio/wav",
      };
    },
  };
}

import type { AudioFormat } from "./types";

const FORMAT_BY_MIME: ReadonlyMap<string, AudioFormat> = new Map([
  ["audio/webm", "webm"],
  ["audio/mp4", "mp4"],
  ["audio/ogg", "ogg"],
]);

/** 형식별 앞부분 바이트. mp4 는 앞 4바이트가 박스 크기라 그 뒤의 "ftyp" 를 본다. */
const MAGIC: Record<AudioFormat, { offset: number; bytes: number[] }> = {
  webm: { offset: 0, bytes: [0x1a, 0x45, 0xdf, 0xa3] },
  mp4: { offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] },
  ogg: { offset: 0, bytes: [0x4f, 0x67, 0x67, 0x53] },
};

/** "audio/webm;codecs=opus" → "webm". 허용 목록 밖이면 null. */
export function parseAudioFormat(
  contentType: string | null,
): AudioFormat | null {
  const mime = contentType?.split(";", 1)[0]?.trim().toLowerCase();
  return FORMAT_BY_MIME.get(mime ?? "") ?? null;
}

/** 선언한 형식과 실제 앞부분 바이트가 맞는지 확인한다. */
export function matchesMagic(bytes: Uint8Array, format: AudioFormat): boolean {
  const { offset, bytes: magic } = MAGIC[format];
  return magic.every((byte, i) => bytes[offset + i] === byte);
}

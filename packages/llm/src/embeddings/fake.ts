import {
  EMBEDDING_DIMENSIONS,
  type EmbeddingClient,
  EmbeddingError,
} from "./types";

/** 글에 이 낱말이 있으면 실패한다(낱말 검색 전환 확인용). */
export const FAKE_EMBED_FAIL = "FAKE_EMBED_FAIL";

/** FNV-1a. 같은 두 글자는 항상 같은 자리에 더해진다. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  }
  return value >>> 0;
}

function toVector(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const chars = Array.from(text.toLowerCase().replace(/\s+/g, " "));
  for (let i = 0; i < Math.max(1, chars.length - 1); i += 1) {
    const slot = hash(chars.slice(i, i + 2).join("")) % EMBEDDING_DIMENSIONS;
    vector[slot] = (vector[slot] ?? 0) + 1;
  }
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
}

/** 키 없이 쓰는 결정적 임베딩. 겹치는 글자가 많을수록 가깝고, 뜻은 구별하지 못한다. */
export function createFakeEmbeddingClient(): EmbeddingClient {
  return {
    model: "fake",
    async embed(texts, _kind, signal) {
      if (signal.aborted) throw new EmbeddingError("aborted");
      if (texts.some((text) => text.includes(FAKE_EMBED_FAIL))) {
        throw new EmbeddingError("upstream");
      }
      return texts.map(toVector);
    },
  };
}

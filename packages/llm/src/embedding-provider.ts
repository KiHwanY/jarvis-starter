import "server-only";
import { env } from "@jarvis/shared/env";
import { createFakeEmbeddingClient } from "./embeddings/fake";
import type { EmbeddingClient } from "./embeddings/types";
import { createVoyageClient } from "./embeddings/voyage";

let cached: EmbeddingClient | undefined;

/** env.EMBEDDING_PROVIDER 에 따라 1회 만든다. off 면 null. VOYAGE_API_KEY 는 이 모듈에서만 읽는다. */
export function getEmbeddingClient(): EmbeddingClient | null {
  if (env.EMBEDDING_PROVIDER === "off") return null;
  if (cached !== undefined) return cached;
  if (env.EMBEDDING_PROVIDER === "fake") {
    cached = createFakeEmbeddingClient();
    return cached;
  }
  if (env.VOYAGE_API_KEY === undefined) {
    // env 검증(superRefine)이 이미 막지만 타입상 한 번 더 확인한다. 값은 메시지에 넣지 않는다.
    throw new Error(
      "VOYAGE_API_KEY is required when EMBEDDING_PROVIDER=voyage",
    );
  }
  cached = createVoyageClient({
    apiKey: env.VOYAGE_API_KEY,
    baseUrl: env.VOYAGE_BASE_URL,
    model: env.EMBEDDING_MODEL,
  });
  return cached;
}

import "server-only";
import { z } from "zod";
import {
  EMBEDDING_DIMENSIONS,
  type EmbeddingClient,
  EmbeddingError,
} from "./types";

export const DEFAULT_VOYAGE_MODEL = "voyage-4";

/** 필요한 필드만 검증한다. 숫자는 유한해야 한다(z.number 가 NaN·Infinity 를 거부). */
const responseSchema = z.object({
  data: z.array(
    z.object({
      index: z.int().min(0),
      embedding: z.array(z.number()).length(EMBEDDING_DIMENSIONS),
    }),
  ),
});

export interface VoyageClientOptions {
  apiKey: string;
  baseUrl: string;
  model?: string | undefined;
  /** 테스트용 주입. 기본은 전역 fetch. */
  fetch?: typeof fetch;
}

/** Voyage 임베딩 어댑터. 재시도 없음. 실패는 EmbeddingError 코드로만 알린다. */
export function createVoyageClient({
  apiKey,
  baseUrl,
  model = DEFAULT_VOYAGE_MODEL,
  fetch: fetchImpl = fetch,
}: VoyageClientOptions): EmbeddingClient {
  return {
    model,
    async embed(texts, kind, signal) {
      if (texts.length === 0) return [];
      const failure = () =>
        new EmbeddingError(signal.aborted ? "aborted" : "upstream");
      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}/v1/embeddings`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            input: texts,
            model,
            input_type: kind,
            output_dimension: EMBEDDING_DIMENSIONS,
          }),
          // 다른 호스트로 넘어가면 키와 대화 글이 따라가므로 허용하지 않는다.
          redirect: "error",
          signal,
        });
      } catch {
        // 오류 객체에는 요청 정보가 섞일 수 있어 버리고 코드만 남긴다.
        throw failure();
      }
      if (!response.ok) {
        // 읽지 않은 본문이 연결을 붙잡지 않게 버린다. 정리 실패는 결과에 영향이 없어 무시한다.
        void response.body?.cancel().catch(() => {});
        throw new EmbeddingError(
          response.status === 429 ? "rate_limited" : "upstream",
        );
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw failure();
      }
      const parsed = responseSchema.safeParse(body);
      if (!parsed.success) throw new EmbeddingError("upstream");
      const sorted = parsed.data.data.toSorted((a, b) => a.index - b.index);
      // 하나라도 빠지거나 겹치면 다른 글의 벡터가 저장되므로 전부 버린다.
      if (
        sorted.length !== texts.length ||
        sorted.some((item, i) => item.index !== i)
      ) {
        throw new EmbeddingError("upstream");
      }
      return sorted.map((item) => item.embedding);
    },
  };
}

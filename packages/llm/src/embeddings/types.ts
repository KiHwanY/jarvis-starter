/** DB 의 vector(1024) 컬럼과 같아야 한다. */
export const EMBEDDING_DIMENSIONS = 1024;

export type EmbeddingKind = "document" | "query";

export interface EmbeddingClient {
  /** 벡터와 함께 저장한다. 모델이 다르면 서로 비교할 수 없다. */
  readonly model: string;
  /** 입력 순서대로 1024차원 벡터를 돌려준다. */
  embed(
    texts: readonly string[],
    kind: EmbeddingKind,
    signal: AbortSignal,
  ): Promise<number[][]>;
}

export type EmbeddingErrorCode = "upstream" | "rate_limited" | "aborted";

/** 임베딩 실패. 메시지에는 코드만 넣는다(키·보낸 글·응답 원문 금지). */
export class EmbeddingError extends Error {
  readonly code: EmbeddingErrorCode;

  constructor(code: EmbeddingErrorCode) {
    super(`embedding failed: ${code}`);
    this.name = "EmbeddingError";
    this.code = code;
  }
}

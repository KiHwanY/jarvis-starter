export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface SearchClient {
  readonly name: string;
  search(
    query: string,
    maxResults: number,
    signal: AbortSignal,
  ): Promise<SearchResult[]>;
}

export type SearchErrorCode = "upstream" | "rate_limited" | "aborted";

/** 검색 실패. 메시지에는 코드만 넣는다(키·응답 원문·URL 쿼리 금지). */
export class SearchError extends Error {
  readonly code: SearchErrorCode;

  constructor(code: SearchErrorCode) {
    super(`search failed: ${code}`);
    this.name = "SearchError";
    this.code = code;
  }
}

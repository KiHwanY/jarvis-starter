import "server-only";
import { z } from "zod";
import { type SearchClient, SearchError, type SearchResult } from "./types";

export const TAVILY_SEARCH_URL = "https://api.tavily.com/search";

/** 필요한 필드만 검증한다. 나머지 필드는 무시한다. */
const responseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      content: z.string(),
    }),
  ),
});

export interface TavilyClientOptions {
  apiKey: string;
  /** 테스트용 주입. 기본은 전역 fetch. */
  fetch?: typeof fetch;
}

/** Tavily 검색 어댑터. 재시도 없음. 실패는 SearchError 코드로만 알린다. */
export function createTavilyClient({
  apiKey,
  fetch: fetchImpl = fetch,
}: TavilyClientOptions): SearchClient {
  return {
    name: "tavily",
    async search(query, maxResults, signal): Promise<SearchResult[]> {
      let response: Response;
      try {
        response = await fetchImpl(TAVILY_SEARCH_URL, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            query,
            max_results: maxResults,
            search_depth: "basic",
          }),
          signal,
        });
      } catch {
        // 오류 객체에는 요청 정보가 섞일 수 있어 버리고 코드만 남긴다.
        throw new SearchError(signal.aborted ? "aborted" : "upstream");
      }
      if (!response.ok) {
        // 읽지 않은 본문이 연결을 붙잡지 않게 버린다. 정리 실패는 결과에 영향이 없어 무시한다.
        void response.body?.cancel().catch(() => {});
        throw new SearchError(
          response.status === 429 ? "rate_limited" : "upstream",
        );
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new SearchError(signal.aborted ? "aborted" : "upstream");
      }
      const parsed = responseSchema.safeParse(body);
      if (!parsed.success) throw new SearchError("upstream");
      return parsed.data.results.map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.content,
      }));
    },
  };
}

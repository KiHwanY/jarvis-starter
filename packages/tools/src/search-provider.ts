import "server-only";
import { env } from "@jarvis/shared/env";
import { createFakeSearchClient } from "./search/fake";
import { createTavilyClient } from "./search/tavily";
import type { SearchClient } from "./search/types";

let cached: SearchClient | undefined;

/** env.WEB_SEARCH_PROVIDER 에 따라 검색 클라이언트를 1회 만든다. TAVILY_API_KEY 는 이 모듈에서만 읽는다. */
export function getSearchClient(): SearchClient {
  if (cached !== undefined) return cached;
  if (env.WEB_SEARCH_PROVIDER === "fake") {
    cached = createFakeSearchClient();
    return cached;
  }
  if (env.TAVILY_API_KEY === undefined) {
    // env 검증(superRefine)이 이미 막지만 타입상 한 번 더 확인한다. 값은 메시지에 넣지 않는다.
    throw new Error(
      "TAVILY_API_KEY is required when WEB_SEARCH_PROVIDER=tavily",
    );
  }
  cached = createTavilyClient({ apiKey: env.TAVILY_API_KEY });
  return cached;
}

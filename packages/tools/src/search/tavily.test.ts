import { describe, expect, it, vi } from "vitest";
import { createTavilyClient, TAVILY_SEARCH_URL } from "./tavily";
import { SearchError } from "./types";

const KEY = "tvly-unit-marker-0000000000000000";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const OK_BODY = {
  query: "q",
  results: [
    { title: "T1", url: "https://a.example", content: "C1", score: 0.9 },
    { title: "T2", url: "https://b.example", content: "C2", score: 0.8 },
  ],
};

async function captureSearchError(
  promise: Promise<unknown>,
): Promise<SearchError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SearchError) return error;
    throw error;
  }
  throw new Error("expected a SearchError");
}

describe("tavily client", () => {
  it("POSTs the query with a Bearer key and maps results", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(OK_BODY));
    const signal = new AbortController().signal;
    const results = await createTavilyClient({
      apiKey: KEY,
      fetch: fetchMock,
    }).search("서울 날씨", 3, signal);
    expect(results).toEqual([
      { title: "T1", url: "https://a.example", snippet: "C1" },
      { title: "T2", url: "https://b.example", snippet: "C2" },
    ]);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(TAVILY_SEARCH_URL);
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("authorization")).toBe(
      `Bearer ${KEY}`,
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      query: "서울 날씨",
      max_results: 3,
      search_depth: "basic",
    });
    expect(init?.signal).toBe(signal);
  });

  it.each([
    [429, "rate_limited"],
    [401, "upstream"],
    [500, "upstream"],
  ])(
    "maps HTTP %i to SearchError(%s) without leaking the body or key",
    async (status, code) => {
      const fetchMock = vi.fn<typeof fetch>(async () =>
        jsonResponse({ detail: `invalid key ${KEY}` }, status),
      );
      const error = await captureSearchError(
        createTavilyClient({ apiKey: KEY, fetch: fetchMock }).search(
          "q",
          3,
          new AbortController().signal,
        ),
      );
      expect(error.code).toBe(code);
      expect(String(error)).not.toContain(KEY);
    },
  );

  it("rejects a response that does not match the schema", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({ results: [{ title: 1 }] }),
    );
    const error = await captureSearchError(
      createTavilyClient({ apiKey: KEY, fetch: fetchMock }).search(
        "q",
        3,
        new AbortController().signal,
      ),
    );
    expect(error.code).toBe("upstream");
  });

  it("maps a network error to upstream and an abort to aborted, dropping the original error", async () => {
    const network = vi.fn<typeof fetch>(async () => {
      throw new TypeError(`fetch failed ${KEY}`);
    });
    const error = await captureSearchError(
      createTavilyClient({ apiKey: KEY, fetch: network }).search(
        "q",
        3,
        new AbortController().signal,
      ),
    );
    expect(error.code).toBe("upstream");
    expect(String(error)).not.toContain(KEY);

    const controller = new AbortController();
    const aborting = vi.fn<typeof fetch>(async (_url, init) => {
      controller.abort();
      throw init?.signal?.reason ?? new Error("aborted");
    });
    const aborted = await captureSearchError(
      createTavilyClient({ apiKey: KEY, fetch: aborting }).search(
        "q",
        3,
        controller.signal,
      ),
    );
    expect(aborted.code).toBe("aborted");
  });
});

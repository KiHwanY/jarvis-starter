import { describe, expect, it, vi } from "vitest";
import { EmbeddingError } from "./types";
import { createVoyageClient } from "./voyage";

const KEY = "pa-unit-marker-0000000000000000";
const vector = (value: number, size = 1024) => new Array(size).fill(value);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function setup(reply: () => Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(reply);
  const client = createVoyageClient({
    apiKey: KEY,
    baseUrl: "https://api.voyageai.com",
    fetch: fetchMock,
  });
  const signal = new AbortController().signal;
  return {
    fetchMock,
    embed: (texts: string[]) => client.embed(texts, "document", signal),
  };
}

async function captured(promise: Promise<unknown>): Promise<EmbeddingError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  if (error instanceof EmbeddingError) return error;
  throw new Error("expected an EmbeddingError");
}

describe("voyage client", () => {
  it("posts the texts and returns vectors in input order", async () => {
    const { fetchMock, embed } = setup(async () =>
      json({
        data: [
          { index: 1, embedding: vector(0.2) },
          { index: 0, embedding: vector(0.1) },
        ],
      }),
    );
    const result = await embed(["가", "나"]);
    expect(result.map((v) => v[0])).toEqual([0.1, 0.2]);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://api.voyageai.com/v1/embeddings");
    expect(init?.redirect).toBe("error");
    expect(new Headers(init?.headers).get("authorization")).toBe(
      `Bearer ${KEY}`,
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      input: ["가", "나"],
      model: "voyage-4",
      input_type: "document",
      output_dimension: 1024,
    });
  });

  it("does not call the API for an empty list", async () => {
    const { fetchMock, embed } = setup(async () => json({}));
    expect(await embed([])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["too few", [{ index: 0, embedding: vector(0) }]],
    [
      "duplicate index",
      [
        { index: 0, embedding: vector(0) },
        { index: 0, embedding: vector(0) },
      ],
    ],
    [
      "wrong dimensions",
      [
        { index: 0, embedding: vector(0) },
        { index: 1, embedding: vector(0, 512) },
      ],
    ],
    [
      "not a number",
      [
        { index: 0, embedding: vector(0) },
        { index: 1, embedding: [...vector(0, 1023), null] },
      ],
    ],
  ])("rejects a response with %s", async (_name, data) => {
    const { embed } = setup(async () => json({ data }));
    expect((await captured(embed(["가", "나"]))).code).toBe("upstream");
  });

  it.each([
    [429, "rate_limited"],
    [401, "upstream"],
    [500, "upstream"],
  ])("maps HTTP %i to %s without the key or body", async (status, code) => {
    const { embed } = setup(async () => json({ detail: KEY }, status));
    const error = await captured(embed(["가"]));
    expect(error.code).toBe(code);
    expect(`${error} ${JSON.stringify(error)}`).not.toContain(KEY);
  });

  it("drops the original error of a refused redirect or network failure", async () => {
    const { embed } = setup(async () => {
      throw new TypeError(`redirect ${KEY}`);
    });
    const error = await captured(embed(["가"]));
    expect(error.code).toBe("upstream");
    expect(error.cause).toBeUndefined();
    expect(String(error)).not.toContain(KEY);
  });

  it("reports an abort as aborted", async () => {
    const controller = new AbortController();
    const client = createVoyageClient({
      apiKey: KEY,
      baseUrl: "https://api.voyageai.com",
      fetch: async () => {
        controller.abort();
        throw new Error("stopped");
      },
    });
    const error = await captured(
      client.embed(["가"], "query", controller.signal),
    );
    expect(error.code).toBe("aborted");
  });
});

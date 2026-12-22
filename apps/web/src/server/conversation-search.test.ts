import { type EmbeddingClient, EmbeddingError } from "@jarvis/llm";
import { describe, expect, it, vi } from "vitest";
import {
  type ConversationSearchDeps,
  createConversationSearch,
} from "./conversation-search";

const found = (userText: string) => ({
  askedAt: new Date(0),
  userText,
  assistantText: "",
});

const unindexed = (count: number, text = "글") =>
  Array.from({ length: count }, (_, i) => ({
    questionId: `q${i}`,
    answerId: `a${i}`,
    userText: text,
    assistantText: text,
  }));

function setup(
  options: {
    embed?: EmbeddingClient["embed"];
    off?: boolean;
    limitReached?: boolean;
    turns?: ReturnType<typeof unindexed>;
    deps?: Partial<ConversationSearchDeps>;
  } = {},
) {
  const embed = vi.fn<EmbeddingClient["embed"]>(
    options.embed ?? (async (texts) => texts.map((_, i) => [i])),
  );
  const deps = {
    getClient: () => (options.off ? null : { model: "m1", embed }),
    dailyCharLimit: 1000,
    searchByKeywords: vi.fn(async () => [found("낱말")]),
    searchByEmbedding: vi.fn(async () => [found("의미")]),
    listUnindexed: vi.fn(async ({ limit }: { limit: number }) =>
      (options.turns ?? []).slice(0, limit),
    ),
    saveEmbeddings: vi.fn(async () => {}),
    reserveChars: vi.fn<ConversationSearchDeps["reserveChars"]>(async () => ({
      ok: options.limitReached !== true,
    })),
    log: vi.fn<ConversationSearchDeps["log"]>(),
  } satisfies ConversationSearchDeps;
  const search = createConversationSearch({ ...deps, ...options.deps });
  const run = (
    overrides: Partial<Parameters<typeof search>[0]> = {},
    signal = new AbortController().signal,
  ) =>
    search(
      {
        userId: "u",
        excludeConversationId: "c",
        query: "비밀여행",
        keywords: ["여행"],
        limit: 5,
        ...overrides,
      },
      signal,
    );
  return { deps, embed, run };
}

describe("conversation search", () => {
  it("sends nothing out and searches by keyword when embeddings are off", async () => {
    const { deps, run } = setup({ off: true, turns: unindexed(1) });
    expect(await run()).toEqual({
      turns: [found("낱말")],
      mode: "keyword",
      incomplete: false,
    });
    expect(deps.listUnindexed).not.toHaveBeenCalled();
    expect(deps.reserveChars).not.toHaveBeenCalled();
    expect(deps.log).not.toHaveBeenCalled();
  });

  it("indexes pending turns, then searches with the query vector", async () => {
    const { deps, embed, run } = setup({ turns: unindexed(2) });
    expect(await run()).toMatchObject({ mode: "semantic", incomplete: false });
    expect(embed.mock.calls.map(([texts, kind]) => [texts, kind])).toEqual([
      [["비밀여행"], "query"],
      [["사용자: 글\n자비스: 글", "사용자: 글\n자비스: 글"], "document"],
    ]);
    // 외부로 보낼 글의 범위: 이 사용자의 대화이고 지금 대화는 뺀다.
    expect(deps.listUnindexed).toHaveBeenCalledWith({
      userId: "u",
      excludeConversationId: "c",
      model: "m1",
      maxChars: 1000,
      limit: 301,
    });
    expect(deps.reserveChars.mock.calls).toEqual([
      ["u", 4, 1000],
      ["u", 26, 1000],
    ]);
    expect(deps.saveEmbeddings).toHaveBeenCalledWith("u", "m1", [
      { questionId: "q0", answerId: "a0", embedding: [0] },
      { questionId: "q1", answerId: "a1", embedding: [1] },
    ]);
    expect(deps.searchByEmbedding).toHaveBeenCalledWith(
      expect.objectContaining({ model: "m1", embedding: [0], limit: 5 }),
    );
    expect(deps.searchByKeywords).not.toHaveBeenCalled();
  });

  it("stops at 3 batches of 100 turns and says older turns remain", async () => {
    const { deps, run } = setup({ turns: unindexed(301) });
    expect(await run()).toMatchObject({ mode: "semantic", incomplete: true });
    expect(deps.saveEmbeddings).toHaveBeenCalledTimes(3);
    const all = setup({ turns: unindexed(300) });
    expect(await all.run()).toMatchObject({ incomplete: false });
  });

  it("splits long turns at 50,000 characters", async () => {
    const { embed, run } = setup({ turns: unindexed(80, "가".repeat(1000)) });
    expect(await run()).toMatchObject({ incomplete: true });
    expect(embed.mock.calls.slice(1).map(([texts]) => texts.length)).toEqual([
      24, 24, 24,
    ]);
  });

  it("falls back to keywords when the query fails, without sending turns", async () => {
    const { deps, embed, run } = setup({
      turns: unindexed(1),
      embed: async () => {
        throw new EmbeddingError("rate_limited");
      },
    });
    expect(await run()).toMatchObject({ mode: "keyword" });
    expect(embed).toHaveBeenCalledTimes(1);
    expect(deps.log.mock.calls).toEqual([
      ["[embedding] fallback code=rate_limited"],
    ]);
  });

  it("keeps finished batches when a later one fails, adds keyword hits, and rests before retrying", async () => {
    let calls = 0;
    let time = 1_000_000;
    const { deps, run } = setup({
      turns: unindexed(150),
      deps: { now: () => time },
      embed: async (texts) => {
        calls += 1;
        if (calls === 3) throw new EmbeddingError("upstream");
        return texts.map(() => [0]);
      },
    });
    const partial = {
      turns: [found("의미"), found("낱말")],
      mode: "semantic",
      incomplete: true,
    };
    expect(await run()).toEqual(partial);
    expect(deps.saveEmbeddings).toHaveBeenCalledTimes(1);
    expect(deps.log.mock.calls).toEqual([
      ["[embedding] index stopped code=upstream"],
    ]);

    expect(await run()).toEqual(partial);
    expect(deps.listUnindexed).toHaveBeenCalledTimes(1);

    time += 10 * 60_000;
    expect(await run()).toMatchObject({ turns: [found("의미")] });
    expect(deps.listUnindexed).toHaveBeenCalledTimes(2);
  });

  it("does not call the API over the daily limit", async () => {
    const { deps, embed, run } = setup({ limitReached: true });
    expect(await run()).toMatchObject({ mode: "keyword" });
    expect(embed).not.toHaveBeenCalled();
    expect(deps.log).toHaveBeenCalledWith(
      "[embedding] fallback code=daily_limit",
    );
  });

  it("falls back after the time budget", async () => {
    const { deps, run } = setup({
      deps: { budgetMs: 10 },
      embed: (_texts, _kind, signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () =>
            reject(new EmbeddingError("aborted")),
          );
        }),
    });
    expect(await run()).toMatchObject({ mode: "keyword" });
    expect(deps.log).toHaveBeenCalledWith("[embedding] fallback code=timeout");
  });

  it("falls back when the database fails, without logging the message", async () => {
    const { deps, run } = setup({
      deps: {
        searchByEmbedding: vi.fn(async () => {
          throw new Error("비밀여행");
        }),
      },
    });
    expect(await run()).toMatchObject({ mode: "keyword" });
    expect(deps.log).toHaveBeenCalledWith("[embedding] fallback code=Error");
  });

  it("does not search again after the user stops", async () => {
    const controller = new AbortController();
    const { deps, run } = setup({
      embed: async () => {
        controller.abort();
        throw new EmbeddingError("aborted");
      },
    });
    await expect(run({}, controller.signal)).rejects.toThrow();
    expect(deps.searchByKeywords).not.toHaveBeenCalled();
  });

  it("lists the period newest first when only dates are asked", async () => {
    const { embed, run } = setup();
    expect(await run({ keywords: [], from: new Date(0) })).toMatchObject({
      mode: "keyword",
    });
    expect(embed).not.toHaveBeenCalled();
    expect(await run({ keywords: [] })).toMatchObject({ mode: "semantic" });
  });
});

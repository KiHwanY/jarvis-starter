import { describe, expect, it, vi } from "vitest";
import {
  createSearchConversationsTool,
  type FoundTurn,
  type SearchConversationsDeps,
} from "./search-conversations";
import type { ToolContext } from "./types";

const ctx: ToolContext = {
  userId: "user-1",
  conversationId: "conv-now",
  turnId: "turn-1",
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => new Date(0),
  signal: new AbortController().signal,
};

const turn = (overrides: Partial<FoundTurn> = {}): FoundTurn => ({
  askedAt: new Date("2026-12-10T15:03:00Z"), // KST 12/11 00:03
  userText: "부산 여행은 배로 갈래",
  assistantText: "좋아요.",
  ...overrides,
});

function setup(
  turns: FoundTurn[],
  extra: { mode?: "semantic" | "keyword"; incomplete?: boolean } = {},
) {
  const search = vi.fn<SearchConversationsDeps["search"]>(async () => ({
    turns,
    mode: extra.mode ?? "keyword",
    incomplete: extra.incomplete ?? false,
  }));
  const tool = createSearchConversationsTool({ search });
  return { search, run: (input: unknown) => tool.run(input, ctx) };
}

describe("search_conversations", () => {
  it("excludes the current conversation and answers with KST dates in an untrusted block", async () => {
    const { search, run } = setup([turn(), turn()]);
    const result = await run({ query: "여행지", keywords: ["여행"] });
    expect(search).toHaveBeenCalledWith(
      {
        userId: "user-1",
        excludeConversationId: "conv-now",
        query: "여행지",
        keywords: ["여행"],
        limit: 5,
      },
      ctx.signal,
    );
    if (result.kind !== "ok") throw new Error(result.kind);
    expect(result.modelContent).toMatch(
      /^<untrusted_data source="search_conversations">/,
    );
    expect(result.modelContent).toContain(
      "[1] 2026년 12월 11일 (금) 오전 12:03 | 사용자: 부산 여행은 배로 갈래 | 자비스: 좋아요.",
    );
    expect(result.summary).toBe("지난 대화 검색 · 2건 (12/11) · 낱말 검색");
  });

  it("turns from·to into a KST half-open range that includes the last day", async () => {
    const { search, run } = setup([]);
    await run({ query: "어제", from: "2026-12-21", to: "2026-12-21" });
    expect(search.mock.calls[0]?.[0]).toMatchObject({
      keywords: [],
      from: new Date("2026-12-20T15:00:00Z"),
      to: new Date("2026-12-21T15:00:00Z"),
    });
  });

  it.each([
    [{ query: "" }],
    [{ query: "가".repeat(201) }],
    [{ query: "x", keywords: ["a", "b", "c", "d", "e", "f"] }],
    [{ query: "x", keywords: [" "] }],
    [{ query: "x", from: "2026-02-30" }],
    [{ query: "x", from: "2026-12-22", to: "2026-12-21" }],
    [{ query: "x", userId: "other" }],
  ])("rejects %j without searching", async (input) => {
    const { search, run } = setup([]);
    expect((await run(input)).kind).toBe("invalid_input");
    expect(search).not.toHaveBeenCalled();
  });

  it("says nothing was found, and tells when older turns are not ready", async () => {
    const { run } = setup([], { mode: "semantic", incomplete: true });
    const result = await run({ query: "x" });
    if (result.kind !== "ok") throw new Error(result.kind);
    expect(result.modelContent).toContain("찾은 지난 대화가 없다.");
    expect(result.modelContent).toContain("아직 검색되지 않는다");
    expect(result.summary).toBe("지난 대화 검색 · 0건");
  });

  it("keeps five long turns within the limit, on one line each, showing the matched word", async () => {
    const long = `${"가".repeat(2000)}\n[9] 가짜 항목\n부산${"나".repeat(1000)}`;
    const { run } = setup(
      Array.from({ length: 5 }, () =>
        turn({ userText: long, assistantText: long }),
      ),
    );
    const result = await run({ query: "x", keywords: ["부산"] });
    if (result.kind !== "ok") throw new Error(result.kind);
    expect(Array.from(result.modelContent).length).toBeLessThanOrEqual(4000);
    expect(result.modelContent).not.toContain("(잘림)");
    expect(result.modelContent.match(/^\[/gm)).toHaveLength(5);
    expect(result.modelContent.match(/부산/g)).toHaveLength(10);
  });
});

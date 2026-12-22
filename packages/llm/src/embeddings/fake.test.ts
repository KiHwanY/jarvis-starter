import { describe, expect, it } from "vitest";
import { createFakeEmbeddingClient, FAKE_EMBED_FAIL } from "./fake";

const signal = new AbortController().signal;
const embed = (texts: string[]) =>
  createFakeEmbeddingClient().embed(texts, "document", signal);
const dot = (a: number[] = [], b: number[] = []) =>
  a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);

describe("fake embeddings", () => {
  it("returns unit vectors of 1024 numbers, closer for shared text", async () => {
    const [query, near, far] = await embed([
      "제주도 귤",
      "제주도에서 귤 따기",
      "회의 자료 정리",
    ]);
    expect(query).toHaveLength(1024);
    expect(dot(query, query)).toBeCloseTo(1);
    expect(dot(query, near)).toBeGreaterThan(dot(query, far));
  });

  it("handles one character and fails on the marker", async () => {
    const [one] = await embed(["귤"]);
    expect(dot(one, one)).toBeCloseTo(1);
    await expect(embed(["a", FAKE_EMBED_FAIL])).rejects.toMatchObject({
      code: "upstream",
    });
  });
});

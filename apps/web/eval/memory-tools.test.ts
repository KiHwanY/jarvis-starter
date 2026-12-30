import { expect, it } from "vitest";
import { createMemoryTools } from "./memory-tools";

const kst = (time: string) => new Date(`2027-01-07T${time}:00+09:00`);

it("finds past turns like the database: newest first, best keyword match first", async () => {
  const tools = createMemoryTools({
    turns: [
      { at: "2026-12-01", user: "캠핑장 예약", assistant: "별빛마루" },
      { at: "2026-12-20", user: "캠핑 준비물", assistant: "침낭" },
    ],
  });
  const search = async (keywords: string[], from?: Date) =>
    (
      await tools.search(
        {
          userId: "u",
          excludeConversationId: "c",
          query: "캠핑",
          keywords,
          limit: 5,
          ...(from === undefined ? {} : { from }),
        },
        new AbortController().signal,
      )
    ).turns.map((t) => t.assistantText);
  expect(await search([])).toEqual(["침낭", "별빛마루"]);
  expect(await search(["캠핑", "예약"])).toEqual(["별빛마루", "침낭"]);
  expect(await search(["낚시"])).toEqual([]);
  expect(await search([], new Date("2026-12-10T00:00:00+09:00"))).toEqual([
    "침낭",
  ]);
});

it("does not count events that only touch as overlapping", async () => {
  const tools = createMemoryTools({
    events: [{ title: "회의", start: "2027-01-07T16:00" }],
  });
  const count = (start: string, end: string | null) =>
    tools.countOverlaps("u", {
      startsAt: kst(start),
      endsAt: end === null ? null : kst(end),
    });
  expect(await count("15:00", "16:00")).toBe(0);
  expect(await count("15:00", "16:30")).toBe(1);
  expect(await count("16:00", null)).toBe(1);
});

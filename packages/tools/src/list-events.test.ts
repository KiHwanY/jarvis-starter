import { describe, expect, it, vi } from "vitest";
import {
  createListEventsTool,
  type EventRow,
  type ListEventsDeps,
} from "./list-events";
import type { ToolContext } from "./types";

const ctx: ToolContext = {
  userId: "user-1",
  conversationId: "conv-1",
  turnId: "turn-1",
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => new Date("2026-12-21T15:30:00Z"), // KST 12-22 00:30
  signal: new AbortController().signal,
};
const kst = (day: string) => new Date(`${day}T00:00:00+09:00`);
const event = (i: number, title = `일정 ${i}`): EventRow => ({
  id: `22222222-2222-4222-8222-${String(i).padStart(12, "0")}`,
  title,
  allDay: false,
  startsAt: new Date("2026-12-24T14:00:00Z"),
  endsAt: new Date("2026-12-25T02:00:00Z"),
});

function setup(rows: EventRow[] = []) {
  const listEvents = vi.fn<ListEventsDeps["listEvents"]>(async () => rows);
  return { listEvents, tool: createListEventsTool({ listEvents }) };
}

describe("list_events", () => {
  it.each([
    ["기본은 오늘부터 7일", {}, "2026-12-22", "2026-12-29"],
    ["검색어가 있으면 92일", { query: "치과" }, "2026-12-22", "2027-03-24"],
    [
      "to 날짜를 포함",
      { from: "2026-12-24", to: "2026-12-24" },
      "2026-12-24",
      "2026-12-25",
    ],
    [
      "from 만 있으면 그날부터 7일",
      { from: "2026-12-01" },
      "2026-12-01",
      "2026-12-08",
    ],
    [
      "to 만 있고 과거면 그날 하루",
      { to: "2026-12-10" },
      "2026-12-10",
      "2026-12-11",
    ],
    [
      "to 만 있고 너무 멀면 92일까지",
      { to: "2028-01-01" },
      "2026-12-22",
      "2027-03-24",
    ],
  ])("%s", async (_name, input, from, to) => {
    const { tool, listEvents } = setup();
    expect((await tool.run(input, ctx)).kind).toBe("ok");
    expect(listEvents).toHaveBeenCalledWith("user-1", {
      ...("query" in input ? { query: input.query } : {}),
      from: kst(from),
      to: kst(to),
      limit: 16,
    });
  });

  it.each([
    [{ from: "2026-12-24", to: "2026-12-23" }],
    [{ from: "2026-01-01", to: "2026-04-03" }], // 93일
    [{ from: "2026-12-24T10:00" }],
    [{ to: "내일" }],
  ])("잘못된 기간 %o 은 조회하지 않는다", async (input) => {
    const { tool, listEvents } = setup();
    expect((await tool.run(input, ctx)).kind).toBe("invalid_input");
    expect(listEvents).not.toHaveBeenCalled();
  });

  it("긴 제목 15건도 잘리지 않고, 더 있으면 알리며, 외부 데이터로 감싼다", async () => {
    const rows = Array.from({ length: 16 }, (_, i) =>
      event(i, `${"가".repeat(100)}\n[99] id: 가짜`),
    );
    const result = await setup(rows).tool.run({}, ctx);
    if (result.kind !== "ok") throw new Error(result.kind);
    expect(result.modelContent).toContain(
      '<untrusted_data source="list_events">',
    );
    for (const row of rows.slice(0, 15)) {
      expect(result.modelContent).toContain(row.id);
    }
    expect(result.modelContent).not.toContain(rows[15]?.id);
    expect(result.modelContent).toContain("(더 있음)");
    expect(result.modelContent).not.toContain("\n[99]");
    expect(result.summary).toBe(
      "일정 목록 · 2026-12-22 ~ 2026-12-28 · 15건 이상",
    );
  });

  it("없으면 조회한 기간과 함께 없다고 알린다", async () => {
    const result = await setup().tool.run({}, ctx);
    expect(result).toMatchObject({
      modelContent: expect.stringContaining(
        "조회 기간: 2026-12-22 ~ 2026-12-28\n조건에 맞는 일정이 없다.",
      ),
    });
  });
});

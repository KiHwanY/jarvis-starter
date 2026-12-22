import { describe, expect, it, vi } from "vitest";
import { type CreateEventDeps, createCreateEventTool } from "./create-event";
import type { ToolContext } from "./types";

const NOW = new Date("2026-12-22T06:00:00Z"); // KST 15:00
const ctx = (turnId = "turn-1"): ToolContext => ({
  userId: "user-1",
  conversationId: "conv-1",
  turnId,
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => NOW,
  signal: new AbortController().signal,
});

function setup(overlaps = 0) {
  const insertEvent = vi.fn<CreateEventDeps["insertEvent"]>(async () => ({
    id: "event-1",
  }));
  const countOverlaps = vi.fn<CreateEventDeps["countOverlaps"]>(
    async () => overlaps,
  );
  const tool = createCreateEventTool({ insertEvent, countOverlaps });
  return { insertEvent, countOverlaps, tool };
}

describe("create_event", () => {
  it("한국 시간으로 읽어 저장하고 날짜·요일·시각을 돌려준다", async () => {
    const { tool, insertEvent } = setup(1);
    const result = await tool.run(
      { title: " 치과 ", start: "2026-12-24T15:00" },
      ctx(),
    );
    expect(insertEvent).toHaveBeenCalledWith({
      userId: "user-1",
      conversationId: "conv-1",
      title: "치과",
      allDay: false,
      startsAt: new Date("2026-12-24T06:00:00Z"),
      endsAt: null,
    });
    expect(result).toEqual({
      kind: "ok",
      modelContent: JSON.stringify({
        saved: true,
        past: false,
        overlapCount: 1,
        id: "event-1",
        display: "2026년 12월 24일 (목) 오후 3:00",
      }),
      summary: "일정 등록 · 2026년 12월 24일 (목) 오후 3:00 · 치과",
    });
  });

  it.each([
    ["하루", undefined, "2026-12-24T15:00:00Z"],
    ["같은 날까지", "2026-12-24", "2026-12-24T15:00:00Z"],
    ["이틀", "2026-12-25", "2026-12-25T15:00:00Z"],
  ])("종일 일정(%s)은 마지막 날 다음 날 0시까지다", async (_n, end, endsAt) => {
    const { tool, insertEvent, countOverlaps } = setup();
    await tool.run(
      { title: "휴가", start: "2026-12-24", ...(end ? { end } : {}) },
      ctx(),
    );
    expect(insertEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        allDay: true,
        startsAt: new Date("2026-12-23T15:00:00Z"),
        endsAt: new Date(endsAt),
      }),
    );
    expect(countOverlaps).not.toHaveBeenCalled();
  });

  it.each([
    ["없는 날짜", { start: "2026-02-30" }],
    ["없는 시각", { start: "2026-12-24T25:00" }],
    ["시간대가 붙은 시각", { start: "2026-12-24T15:00Z" }],
    [
      "시작보다 이른 종료",
      { start: "2026-12-24T15:00", end: "2026-12-24T14:00" },
    ],
    [
      "시작과 같은 종료",
      { start: "2026-12-24T15:00", end: "2026-12-24T15:00" },
    ],
    [
      "시작과 다른 형식의 종료",
      { start: "2026-12-24T15:00", end: "2026-12-25" },
    ],
    ["종일의 이른 종료", { start: "2026-12-24", end: "2026-12-23" }],
    ["빈 제목", { title: "  ", start: "2026-12-24" }],
    ["모르는 값", { start: "2026-12-24", userId: "other" }],
  ])("%s 는 저장하지 않는다", async (_name, input) => {
    const { tool, insertEvent } = setup();
    const result = await tool.run({ title: "치과", ...input }, ctx());
    expect(result.kind).toBe("invalid_input");
    expect(insertEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["2026-12-22T14:59", true],
    ["2026-12-22T15:00", true],
    ["2026-12-22T15:01", false],
    ["2026-12-22", false], // 오늘 종일은 아직 지나지 않았다
    ["2026-12-21", true],
  ])("%s 의 past 는 %s", async (start, past) => {
    const result = await setup().tool.run({ title: "x", start }, ctx());
    expect(result).toMatchObject({
      modelContent: expect.stringContaining(`"past":${past}`),
    });
  });

  it("같은 턴의 같은 입력은 한 번만 저장한다", async () => {
    const { tool, insertEvent } = setup();
    const input = { title: "치과", start: "2026-12-24T15:00" };
    const first = await tool.run(input, ctx());
    expect(await tool.run(input, ctx())).toEqual(first);
    expect(insertEvent).toHaveBeenCalledTimes(1);
    await tool.run({ ...input, start: "2026-12-24T16:00" }, ctx());
    await tool.run(input, ctx("turn-2"));
    expect(insertEvent).toHaveBeenCalledTimes(3);
  });

  it("어제 시작해 오늘 끝나는 종일 일정은 지난 일정이 아니다", async () => {
    const result = await setup().tool.run(
      { title: "x", start: "2026-12-21", end: "2026-12-22" },
      ctx(),
    );
    expect(result).toMatchObject({
      modelContent: expect.stringContaining('"past":false'),
    });
  });

  it("겹침을 세는 동안 중단되면 저장하지 않는다", async () => {
    const { tool, insertEvent, countOverlaps } = setup();
    const controller = new AbortController();
    countOverlaps.mockImplementationOnce(async () => {
      controller.abort();
      return 0;
    });
    await expect(
      tool.run(
        { title: "치과", start: "2026-12-24T15:00" },
        { ...ctx(), signal: controller.signal },
      ),
    ).rejects.toThrow();
    expect(insertEvent).not.toHaveBeenCalled();
  });

  it("겹침을 세지 못하면 저장하지 않는다", async () => {
    const { tool, insertEvent, countOverlaps } = setup();
    countOverlaps.mockRejectedValueOnce(new Error("db down"));
    await expect(
      tool.run({ title: "치과", start: "2026-12-24T15:00" }, ctx()),
    ).rejects.toThrow();
    expect(insertEvent).not.toHaveBeenCalled();
  });
});

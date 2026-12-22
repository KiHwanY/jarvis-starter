import { describe, expect, it, vi } from "vitest";
import { createRegistry } from "./define-tool";
import { createDeleteEventTool, type DeleteEventDeps } from "./delete-event";
import { runTool } from "./run-tool";
import type { ToolContext } from "./types";

const ID = "22222222-2222-4222-8222-222222222222";
const ctx: ToolContext = {
  userId: "user-1",
  conversationId: "conv-1",
  turnId: "turn-1",
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => new Date(0),
  signal: new AbortController().signal,
};
const event = {
  id: ID,
  title: "치과",
  allDay: false,
  startsAt: new Date("2026-12-24T06:00:00Z"),
  endsAt: null,
  fingerprint: "f1",
};

function setup(found: typeof event | null = event) {
  const findEvent = vi.fn<DeleteEventDeps["findEvent"]>(async () => found);
  const tool = createDeleteEventTool({ findEvent });
  const call = (input: unknown) =>
    runTool(createRegistry([tool]), { id: "c", name: tool.name, input }, ctx);
  return { findEvent, tool, call };
}

describe("delete_event", () => {
  it("저장된 일정으로 확인 카드 초안만 만든다", async () => {
    const { call, findEvent } = setup();
    const result = await call({ eventId: ID });
    expect(findEvent).toHaveBeenCalledWith("user-1", ID);
    expect(result).toMatchObject({
      status: "confirm_requested",
      summary: "일정 삭제 · 치과",
      draft: {
        kind: "delete_event",
        targetId: ID,
        fingerprint: "f1",
        detail: "치과",
        caption: "2026년 12월 24일 (목) 오후 3:00",
      },
    });
    expect(result.modelContent).not.toContain("치과");
  });

  it("run 은 항상 막힌다", async () => {
    const { tool, findEvent } = setup();
    expect(tool.requiresConfirmation).toBe(true);
    expect(await tool.run({ eventId: ID }, ctx)).toEqual({ kind: "blocked" });
    expect(findEvent).not.toHaveBeenCalled();
  });

  it("없는 id 와 확인을 대신하는 입력을 거절한다", async () => {
    expect(await setup(null).call({ eventId: ID })).toMatchObject({
      errorCode: "target_not_found",
    });
    const { call, findEvent } = setup();
    expect(await call({ eventId: ID, confirmed: true })).toMatchObject({
      errorCode: "invalid_input",
    });
    expect(findEvent).not.toHaveBeenCalled();
  });
});

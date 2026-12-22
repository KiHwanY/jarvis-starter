import { describe, expect, it } from "vitest";
import type { LlmMessage } from "../types";
import { createFakeProvider } from "./fake";

const ID = "22222222-2222-4222-8222-222222222222";
const tools = ["create_event", "list_events", "delete_event"].map((name) => ({
  name,
  description: "",
  inputSchema: {},
}));

async function callsFor(messages: LlmMessage[]) {
  const provider = createFakeProvider({ delayMs: 0 });
  for await (const event of provider.streamChat(messages, {
    signal: new AbortController().signal,
    system: "",
    tools,
  })) {
    if (event.type === "done") {
      return event.toolCalls.map(({ name, input }) => ({ name, input }));
    }
  }
  return [];
}

describe("fake 일정 문구", () => {
  it.each([
    [
      "일정 등록 2026-12-24T15:00 치과 가기",
      "create_event",
      { start: "2026-12-24T15:00", title: "치과 가기" },
    ],
    [
      "일정 등록 2026-12-24~2026-12-25 휴가",
      "create_event",
      { start: "2026-12-24", end: "2026-12-25", title: "휴가" },
    ],
    ["일정 목록", "list_events", {}],
    [
      "일정 목록 2026-12-24~2026-12-25",
      "list_events",
      { from: "2026-12-24", to: "2026-12-25" },
    ],
    ["치과 일정 지워줘", "list_events", { query: "치과" }],
  ])("%s", async (content, name, input) => {
    expect(await callsFor([{ role: "user", content }])).toEqual([
      { name, input },
    ]);
  });

  it("조회한 첫 일정의 삭제 확인을 요청한다", async () => {
    const calls = await callsFor([
      { role: "user", content: "치과 일정 지워줘" },
      {
        role: "assistant",
        text: "",
        toolCalls: [{ id: "t", name: "list_events", input: {} }],
      },
      {
        role: "tool",
        results: [
          {
            toolCallId: "t",
            content: `[1] id: ${ID} | 제목: 치과`,
            isError: false,
          },
        ],
      },
    ]);
    expect(calls).toEqual([{ name: "delete_event", input: { eventId: ID } }]);
  });
});

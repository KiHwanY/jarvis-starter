import type { ActionView } from "@jarvis/shared/actions";
import { describe, expect, it } from "vitest";
import {
  addAction,
  appendText,
  type ChatViewMessage,
  settleFailedTurn,
  upsertTool,
} from "./chat-messages";

const action: ActionView = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "delete_memo",
  detail: "우유",
  caption: "저장",
  status: "pending",
  expiresAt: "2026-12-22T09:00:00.000Z",
};
const user: ChatViewMessage = { id: "u", role: "user", content: "지워줘" };
const empty: ChatViewMessage = { id: "a", role: "assistant", content: "" };
const confirmChip = {
  id: "t1",
  name: "delete_memo",
  status: "confirm_requested",
} as const;

describe("메시지 갱신", () => {
  it("글을 해당 답에만 이어 붙인다", () => {
    const once = appendText([user, empty], "a", "안");
    expect(appendText(once, "a", "녕")).toEqual([
      user,
      { ...empty, content: "안녕" },
    ]);
  });

  it("같은 id 의 칩은 바꾸고 새 id 는 뒤에 더한다", () => {
    const running = {
      id: "t1",
      name: "list_memos",
      status: "running",
    } as const;
    const ok = { ...running, status: "ok", summary: "메모 조회" } as const;
    let messages = upsertTool([empty], "a", running);
    messages = upsertTool(messages, "a", ok);
    messages = upsertTool(messages, "a", { ...confirmChip, id: "t2" });
    expect(messages[0]?.tools).toEqual([ok, { ...confirmChip, id: "t2" }]);
  });

  it("카드를 온 순서대로 더한다", () => {
    const second = { ...action, id: "22222222-2222-4222-8222-222222222222" };
    const messages = addAction(addAction([empty], "a", action), "a", second);
    expect(messages[0]?.actions).toEqual([action, second]);
  });
});

describe("done 없이 끝난 턴", () => {
  it("빈 말풍선은 지우고 다른 메시지는 남긴다", () => {
    expect(settleFailedTurn([user, empty], "a")).toEqual([user]);
  });

  it("카드가 없으면 확인 요청 칩을 오류로 바꾸고 다른 칩은 그대로 둔다", () => {
    const listed = { id: "t0", name: "list_memos", status: "ok" } as const;
    const [message] = settleFailedTurn(
      [{ ...empty, tools: [listed, confirmChip] }],
      "a",
    );
    expect(message?.tools).toEqual([
      listed,
      { ...confirmChip, status: "error" },
    ]);
  });

  it("카드만 있는 답도 지우지 않는다", () => {
    const message = { ...empty, actions: [action] };
    expect(settleFailedTurn([message], "a")).toEqual([message]);
  });

  it("카드를 받았으면 확인 요청 칩을 그대로 둔다", () => {
    const message = { ...empty, tools: [confirmChip], actions: [action] };
    expect(settleFailedTurn([message], "a")).toEqual([message]);
  });
});

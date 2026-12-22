import { describe, expect, it } from "vitest";
import { isInputLocked, shouldRefresh, shouldStartOver } from "./new-chat";

describe("shouldRefresh", () => {
  it("답이 저장된 턴에서만 갱신한다", () => {
    expect(shouldRefresh("done")).toBe(true);
    expect(shouldRefresh("error")).toBe(false);
    expect(shouldRefresh(undefined)).toBe(false);
  });
});

describe("isInputLocked", () => {
  it("보내는 중에는 항상 막는다", () => {
    for (const startedNew of [true, false])
      expect(
        isInputLocked({ sending: true, refreshing: false, startedNew }),
      ).toBe(true);
  });

  it("갱신 중에는 새 대화만 막고 기존 대화는 막지 않는다", () => {
    const state = { sending: false, refreshing: true };
    expect(isInputLocked({ ...state, startedNew: true })).toBe(true);
    expect(isInputLocked({ ...state, startedNew: false })).toBe(false);
  });

  it("보내기와 갱신이 끝나면 풀린다", () => {
    expect(
      isInputLocked({ sending: false, refreshing: false, startedNew: true }),
    ).toBe(false);
  });
});

describe("shouldStartOver", () => {
  it("/chat/{id} 에서 /chat 으로 돌아오면 비운다", () => {
    expect(shouldStartOver("/chat/a", "/chat")).toBe(true);
  });

  it("새 대화가 시작되며 주소가 바뀔 때와 그대로일 때는 비우지 않는다", () => {
    expect(shouldStartOver("/chat", "/chat/a")).toBe(false);
    expect(shouldStartOver("/chat", "/chat")).toBe(false);
  });
});

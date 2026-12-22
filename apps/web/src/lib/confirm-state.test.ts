import type { ActionView } from "@jarvis/shared/actions";
import { describe, expect, it } from "vitest";
import {
  CLICK_QUIET_MS,
  type ConfirmState,
  canExpire,
  confirmReducer,
  createClickGuard,
} from "./confirm-state";

const action: ActionView = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "delete_memo",
  detail: "우유",
  caption: "저장",
  status: "pending",
  expiresAt: "2026-12-22T09:00:00.000Z",
};
const idle: ConfirmState = { action, busy: false, error: null };
const failed: ConfirmState = { ...idle, error: "모름" };

describe("confirmReducer", () => {
  it("보내면 바쁨으로 바꾸고 이전 오류를 지운다", () => {
    expect(confirmReducer(failed, { type: "sent" })).toEqual({
      ...idle,
      busy: true,
    });
  });

  it("서버가 준 실제 상태로 바꾼다", () => {
    const done = { ...action, status: "done", detail: "" } as const;
    expect(
      confirmReducer(
        { ...idle, busy: true },
        { type: "settled", outcome: { kind: "action", action: done } },
      ),
    ).toEqual({ action: done, busy: false, error: null });
  });

  it("오류면 대기 상태로 남아 다시 누를 수 있다", () => {
    expect(
      confirmReducer(
        { ...idle, busy: true },
        { type: "settled", outcome: { kind: "error", message: "모름" } },
      ),
    ).toEqual(failed);
  });

  it("기다리던 카드만 만료시킨다", () => {
    expect(confirmReducer(idle, { type: "expired" }).action.status).toBe(
      "expired",
    );
    const done: ConfirmState = {
      ...idle,
      action: { ...action, status: "done" },
    };
    for (const state of [{ ...idle, busy: true }, failed, done]) {
      expect(canExpire(state)).toBe(false);
      expect(confirmReducer(state, { type: "expired" })).toBe(state);
    }
  });
});

describe("createClickGuard", () => {
  it("누른 직후와 화면이 바뀐 직후의 클릭을 버린다", () => {
    let time = 1_000;
    const guard = createClickGuard(() => time);
    expect(guard.accept()).toBe(true);
    time += 200;
    expect(guard.accept()).toBe(false);
    time = 1_000 + CLICK_QUIET_MS;
    guard.lock(); // 응답이 와서 카드가 줄어듦
    time += CLICK_QUIET_MS - 1;
    expect(guard.accept()).toBe(false);
    time += 1;
    expect(guard.accept()).toBe(true);
  });
});

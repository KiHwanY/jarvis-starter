import type { ActionView } from "@jarvis/shared/actions";
import type { ResolveOutcome } from "./resolve-action";

export interface ConfirmState {
  action: ActionView;
  busy: boolean;
  error: string | null;
}

export type ConfirmEvent =
  | { type: "sent" }
  | { type: "settled"; outcome: ResolveOutcome }
  | { type: "expired" };

/**
 * 화면 타이머로 만료시켜도 되는 상태인지. 보낸 요청의 결과를 모르면 이미 삭제됐을 수 있어
 * "실행하지 않았다"고 말할 수 없다. 버튼을 남겨 두고, 다시 누르면 서버의 실제 상태를 받는다.
 */
export function canExpire(state: ConfirmState): boolean {
  return state.action.status === "pending" && !state.busy && !state.error;
}

export function confirmReducer(
  state: ConfirmState,
  event: ConfirmEvent,
): ConfirmState {
  switch (event.type) {
    case "sent":
      return { ...state, busy: true, error: null };
    case "settled":
      return event.outcome.kind === "action"
        ? { action: event.outcome.action, busy: false, error: null }
        : { ...state, busy: false, error: event.outcome.message };
    case "expired":
      return canExpire(state)
        ? { ...state, action: { ...state.action, status: "expired" } }
        : state;
  }
}

/** 더블클릭 간격(OS 기본값 약 500ms)보다 조금 길게. */
export const CLICK_QUIET_MS = 600;

/**
 * 모든 카드가 함께 쓰는 클릭 잠금. 카드 하나가 처리되면 높이가 줄어 아래 카드가 올라오므로,
 * 더블클릭의 두 번째 클릭이 다른 카드의 "삭제"에 떨어질 수 있다. 누른 직후와 화면이 바뀐 직후의 클릭을 버린다.
 */
export function createClickGuard(now: () => number = () => performance.now()) {
  let lockedUntil = Number.NEGATIVE_INFINITY;
  const lock = () => {
    lockedUntil = now() + CLICK_QUIET_MS;
  };
  return {
    lock,
    /** 받아도 되는 클릭이면 true 를 돌려주고 잠근다. */
    accept(): boolean {
      if (now() < lockedUntil) return false;
      lock();
      return true;
    },
  };
}

/**
 * 새 대화는 /chat 화면에서 주소만 /chat/{id} 로 바꾼다. 답이 실패하거나 끊기면 그 방문 기록은
 * 주소와 화면이 다른 채 남고, 뒤로 가기로 돌아와도 Next 가 그 대화를 불러오지 못한다.
 * 그런 기록에 표시를 남겨, 돌아왔을 때 페이지를 새로 읽게 한다(history-guard.tsx).
 */
const MARK = "jarvisAddressOnly";

/**
 * 주소만 바꾼 방문 기록의 상태값. Next 가 이 객체에 자기 값을 써 넣고, 그 값이 있는 객체를 다시 받으면
 * 주소 변경을 무시한다. 그래서 부를 때마다 새로 만든다.
 */
export function createAddressOnlyState(): object {
  return { [MARK]: true };
}

export function isAddressOnly(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    MARK in state &&
    state[MARK] === true
  );
}

/** 표시만 지우고 Next 가 넣어 둔 값은 그대로 둔다. */
export function withoutMark(state: object): object {
  return Object.fromEntries(
    Object.entries(state).filter(([key]) => key !== MARK),
  );
}

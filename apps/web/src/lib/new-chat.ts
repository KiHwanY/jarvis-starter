/**
 * 새 대화는 /chat 화면에서 시작해 주소만 /chat/{id} 로 바뀐 채 이어지다가,
 * 갱신(router.refresh)이 끝나면 /chat/{id} 화면으로 새로 만들어진다. 그 사이의 판단을 모아 둔다.
 */

/** 답이 저장된 턴에서만 갱신한다. 실패한 턴에서 갱신하면 오류 문구가 화면과 함께 사라진다. */
export function shouldRefresh(terminal: "done" | "error" | undefined): boolean {
  return terminal === "done";
}

/** 새 대화는 갱신이 끝날 때까지 입력을 막는다. 그 전에 보낸 글은 화면이 바뀌며 사라진다. */
export function isInputLocked(state: {
  sending: boolean;
  refreshing: boolean;
  startedNew: boolean;
}): boolean {
  return state.sending || (state.refreshing && state.startedNew);
}

/** 주소만 바뀐 새 대화에서 "새 대화"를 눌러 /chat 으로 돌아왔는지. 이때 화면을 비워야 한다. */
export function shouldStartOver(previous: string, current: string): boolean {
  return previous !== current && current === "/chat";
}

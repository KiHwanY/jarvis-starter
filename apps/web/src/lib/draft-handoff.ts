/**
 * 새 대화의 첫 답이 끝나면 화면이 /chat/{id} 로 새로 만들어진다. 음성으로 보낸 경우 입력창에
 * 쓰던 글이 남아 있을 수 있어 새 화면으로 넘겨준다. 브라우저 메모리에만 둔다.
 */
let handoff: { conversationId: string; text: string } | null = null;

export function handOffDraft(
  conversationId: string | undefined,
  text: string,
): void {
  handoff = conversationId === undefined ? null : { conversationId, text };
}

/** 이 대화로 넘어온 글. 없으면 빈 글. */
export function draftFor(conversationId: string | undefined): string {
  return handoff !== null && handoff.conversationId === conversationId
    ? handoff.text
    : "";
}

/** 받은 뒤에는 지운다. 나중에 다시 열었을 때 이미 보낸 글이 되살아나지 않게 한다. */
export function clearDraft(): void {
  handoff = null;
}

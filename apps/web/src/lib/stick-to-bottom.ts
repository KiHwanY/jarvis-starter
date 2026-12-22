/** 끝에서 이 정도까지는 맨 아래를 보고 있던 것으로 본다. */
const NEAR_BOTTOM = 48;

interface Size {
  width: number;
  height: number;
}

/**
 * 목록이 낮아졌을 때(키보드) 맨 아래로 다시 붙일지.
 * 화면을 돌리면 폭이 바뀌어 글 전체 높이도 달라지므로, 이전 위치를 계산할 수 없어 그대로 둔다.
 */
export function shouldStickToBottom(
  list: { scrollHeight: number; scrollTop: number },
  before: Size,
  after: Size,
): boolean {
  if (after.width !== before.width || after.height >= before.height) {
    return false;
  }
  return list.scrollHeight - list.scrollTop - before.height <= NEAR_BOTTOM;
}

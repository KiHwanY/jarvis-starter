import { createHash } from "node:crypto";

/**
 * 확인 카드에 보여 준 메모와 삭제할 메모가 같은지 비교하는 값.
 * 카드 생성과 실행이 반드시 이 함수를 함께 써야 한다.
 */
export function memoFingerprint(memo: {
  id: string;
  content: string;
  createdAt: Date;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        "memo",
        memo.id,
        memo.content,
        memo.createdAt.toISOString(),
      ]),
    )
    .digest("hex");
}

/** 일정판. 카드에 보여 준 제목·시각이 그대로인지 비교한다. */
export function eventFingerprint(event: {
  id: string;
  title: string;
  allDay: boolean;
  startsAt: Date;
  endsAt: Date | null;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        "event",
        event.id,
        event.title,
        event.allDay,
        event.startsAt.toISOString(),
        event.endsAt?.toISOString() ?? null,
      ]),
    )
    .digest("hex");
}

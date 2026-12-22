import { z } from "zod";

/** 사용자가 화면에서 확인해야 실행되는 작업. 툴 이름과 같다. */
export const confirmActionKinds = ["delete_memo", "delete_event"] as const;
export const confirmActionKindSchema = z.enum(confirmActionKinds);
export type ConfirmActionKind = z.infer<typeof confirmActionKindSchema>;

/** 확인 카드 1장. 문구는 LLM 이 아니라 서버가 DB 의 실제 대상으로 만든다. */
export const actionViewSchema = z.object({
  id: z.uuid(),
  kind: confirmActionKindSchema,
  /** 대상 전문(메모 내용 또는 일정 제목). 실행됐거나 대상이 바뀌면 빈 문자열. */
  detail: z.string(),
  /** 대상 설명. 예: "2026년 12월 22일 (화) 오후 2:03 저장", 일정이면 날짜·시각 */
  caption: z.string(),
  status: z.enum(["pending", "done", "cancelled", "stale", "expired"]),
  expiresAt: z.iso.datetime({ offset: true }),
});
export type ActionView = z.infer<typeof actionViewSchema>;
export type ActionStatus = ActionView["status"];

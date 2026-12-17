import { z } from "zod";

/** POST /api/chat 요청 본문. */
export const chatRequestSchema = z.object({
  conversationId: z.uuid().optional(), // 없으면 새 대화
  message: z.string().trim().min(1).max(4000),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export type ChatErrorCode = "timeout" | "upstream" | "rate_limited";

/** NDJSON 응답의 한 줄(Q6). */
export type ChatStreamEvent =
  | { type: "meta"; conversationId: string }
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; code: ChatErrorCode; message: string };

/** 스트림 중 오류를 사용자에게 보여줄 고정 문구. 업스트림 원문은 절대 담지 않는다. */
export const CHAT_ERROR_MESSAGES: Record<ChatErrorCode, string> = {
  timeout: "응답이 너무 오래 걸려 중단했어요. 다시 시도해 주세요.",
  rate_limited: "지금 요청이 많아요. 잠시 후 다시 시도해 주세요.",
  upstream: "답변을 만드는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
};

export const DAILY_LIMIT_MESSAGE =
  "오늘 사용 한도를 모두 사용했어요. 내일 다시 시도해 주세요.";

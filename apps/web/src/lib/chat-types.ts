import { actionViewSchema } from "@jarvis/shared/actions";
import { z } from "zod";

/** 사용자 메시지 상한. 음성 인식 결과도 이 길이에 맞춘다. */
export const MAX_MESSAGE_CHARS = 4000;

/** POST /api/chat 요청 본문. */
export const chatRequestSchema = z.object({
  conversationId: z.uuid().optional(), // 없으면 새 대화
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
  inputMode: z.enum(["text", "voice"]).optional(), // 없으면 text
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const chatErrorCodeSchema = z.enum([
  "timeout",
  "upstream",
  "rate_limited",
  "daily_limit", // 툴 루프 도중 일일 한도 초과
]);

export const toolStatusSchema = z.enum([
  "running",
  "ok",
  "error",
  "blocked",
  "confirm_requested",
]);
export type ToolStatus = z.infer<typeof toolStatusSchema>;

/** NDJSON 응답의 한 줄(Q6). 클라이언트는 받은 줄을 이 스키마로 검증한다(외부 입력). */
export const chatStreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("meta"), conversationId: z.uuid() }),
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({
    type: z.literal("tool"),
    id: z.string().min(1).max(200),
    name: z.string().min(1).max(64),
    status: toolStatusSchema,
    summary: z.string().max(500).optional(), // 끝났을 때만
  }),
  // 저장까지 끝난 확인 대기 작업. done 바로 앞에 온다.
  z.object({ type: z.literal("action"), action: actionViewSchema }),
  z.object({ type: z.literal("done") }),
  z.object({
    type: z.literal("error"),
    code: chatErrorCodeSchema,
    message: z.string(),
  }),
]);
export type ChatStreamEvent = z.infer<typeof chatStreamEventSchema>;

export const DAILY_LIMIT_MESSAGE =
  "오늘 사용 한도를 모두 사용했어요. 내일 다시 시도해 주세요.";

/** 스트림 중 오류를 사용자에게 보여줄 고정 문구. 업스트림 원문은 절대 담지 않는다. */
export type ChatErrorCode = z.infer<typeof chatErrorCodeSchema>;

export const CHAT_ERROR_MESSAGES: Record<ChatErrorCode, string> = {
  timeout: "응답이 너무 오래 걸려 중단했어요. 다시 시도해 주세요.",
  rate_limited: "지금 요청이 많아요. 잠시 후 다시 시도해 주세요.",
  upstream: "답변을 만드는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
  daily_limit: DAILY_LIMIT_MESSAGE,
};

/** 스트림 오류 이벤트(고정 문구). */
export function chatErrorEvent(code: ChatErrorCode): ChatStreamEvent {
  return { type: "error", code, message: CHAT_ERROR_MESSAGES[code] };
}

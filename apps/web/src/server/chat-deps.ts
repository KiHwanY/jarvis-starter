import "server-only";
import {
  addMessage,
  addTokens,
  createConversation,
  getConversation,
  getCurrentUserId,
  listMessages,
  reserveRequest,
} from "@jarvis/db";
import { getProvider } from "@jarvis/llm/provider";
import { env } from "@jarvis/shared/env";
import type { ChatDeps } from "./chat";

/** 실제 DB·LLM 으로 연결된 runChat 의존성. */
export function createChatDeps(): ChatDeps {
  return {
    userId: getCurrentUserId(),
    limits: {
      requests: env.LLM_DAILY_REQUEST_LIMIT,
      tokens: env.LLM_DAILY_TOKEN_LIMIT,
    },
    getProvider,
    getConversation,
    createConversation,
    listMessages,
    addMessage,
    reserveRequest,
    addTokens,
    now: () => new Date(),
    // 로그에는 코드·시간만 남긴다(키·본문·업스트림 원문 금지).
    log: (line) => console.info(line),
  };
}

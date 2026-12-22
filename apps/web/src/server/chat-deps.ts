import "server-only";
import { randomUUID } from "node:crypto";
import {
  addMessage,
  addTokens,
  countOverlaps,
  createConversation,
  findEvent,
  findMemo,
  getConversation,
  getCurrentUserId,
  insertEvent,
  insertMemo,
  insertMemory,
  listActions,
  listEvents,
  listMemories,
  listMemos,
  listMessages,
  listUnindexedTurns,
  reserveEmbeddingChars,
  reserveRequest,
  saveAssistantTurn,
  saveTurnEmbeddings,
  searchTurnsByEmbedding,
  searchTurnsByKeywords,
} from "@jarvis/db";
import { getEmbeddingClient } from "@jarvis/llm/embedding-provider";
import { getProvider } from "@jarvis/llm/provider";
import { env } from "@jarvis/shared/env";
import {
  createCreateEventTool,
  createDeleteEventTool,
  createDeleteMemoTool,
  createListEventsTool,
  createListMemosTool,
  createRegistry,
  createRememberFactTool,
  createSaveMemoTool,
  createSearchConversationsTool,
  createWebSearchTool,
  getCurrentTimeTool,
  MAX_MEMORIES,
  type ToolRegistry,
} from "@jarvis/tools";
import { getSearchClient } from "@jarvis/tools/search-provider";
import type { ChatDeps } from "./chat";
import { createConversationSearch } from "./conversation-search";

let registry: ToolRegistry | undefined;

/** 툴 레지스트리는 1회 만든다. 검색 클라이언트(키)는 web_search 실행 시점에 얻는다. */
function getTools(): ToolRegistry {
  registry ??= createRegistry([
    getCurrentTimeTool,
    createSaveMemoTool({ insertMemo }),
    createListMemosTool({ listMemos }),
    createDeleteMemoTool({ findMemo }),
    createCreateEventTool({ insertEvent, countOverlaps }),
    createListEventsTool({ listEvents }),
    createDeleteEventTool({ findEvent }),
    createRememberFactTool({ insertMemory }),
    createSearchConversationsTool({
      search: createConversationSearch({
        getClient: getEmbeddingClient,
        dailyCharLimit: env.EMBEDDING_DAILY_CHAR_LIMIT,
        searchByKeywords: searchTurnsByKeywords,
        searchByEmbedding: searchTurnsByEmbedding,
        listUnindexed: listUnindexedTurns,
        saveEmbeddings: saveTurnEmbeddings,
        reserveChars: reserveEmbeddingChars,
        log: (line) => console.info(line),
      }),
    }),
    createWebSearchTool({ getClient: getSearchClient }),
  ]);
  return registry;
}

/** 실제 DB·LLM·툴로 연결된 runChat 의존성. */
export function createChatDeps(): ChatDeps {
  return {
    userId: getCurrentUserId(),
    limits: {
      requests: env.LLM_DAILY_REQUEST_LIMIT,
      tokens: env.LLM_DAILY_TOKEN_LIMIT,
    },
    getProvider,
    getTools,
    newTurnId: randomUUID,
    getConversation,
    createConversation,
    listMessages,
    addMessage,
    listActions,
    listMemories: (userId) => listMemories(userId, MAX_MEMORIES),
    saveAssistantTurn,
    reserveRequest,
    addTokens,
    now: () => new Date(),
    // 로그에는 코드·시간만 남긴다(키·본문·업스트림 원문 금지).
    log: (line) => console.info(line),
  };
}

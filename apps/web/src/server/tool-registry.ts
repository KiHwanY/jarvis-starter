import "server-only";
import {
  type CreateEventDeps,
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
  type DeleteEventDeps,
  type DeleteMemoDeps,
  getCurrentTimeTool,
  type ListEventsDeps,
  type ListMemosDeps,
  type RememberFactDeps,
  type SaveMemoDeps,
  type SearchConversationsDeps,
  type ToolRegistry,
  type WebSearchDeps,
} from "@jarvis/tools";

export type ChatToolDeps = SaveMemoDeps &
  ListMemosDeps &
  DeleteMemoDeps &
  CreateEventDeps &
  ListEventsDeps &
  DeleteEventDeps &
  RememberFactDeps &
  SearchConversationsDeps &
  WebSearchDeps;

/** 채팅이 쓰는 툴 전체. 운영과 평가(eval)가 같은 목록을 쓰도록 저장소만 주입받는다. */
export function createChatRegistry(deps: ChatToolDeps): ToolRegistry {
  return createRegistry([
    getCurrentTimeTool,
    createSaveMemoTool(deps),
    createListMemosTool(deps),
    createDeleteMemoTool(deps),
    createCreateEventTool(deps),
    createListEventsTool(deps),
    createDeleteEventTool(deps),
    createRememberFactTool(deps),
    createSearchConversationsTool(deps),
    createWebSearchTool(deps),
  ]);
}

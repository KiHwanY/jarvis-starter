/** 툴의 분야. common 은 어떤 말에도 섞일 수 있어 에이전트를 나누더라도 모두가 갖는다. */
export type ToolDomain = "common" | "schedule" | "info";

/** 등록된 모든 툴의 분야. 빠진 툴이 있으면 tool-registry 테스트가 실패한다. */
export const TOOL_DOMAINS: Readonly<Record<string, ToolDomain>> = {
  get_current_time: "common",
  save_memo: "schedule",
  list_memos: "schedule",
  delete_memo: "schedule",
  create_event: "schedule",
  list_events: "schedule",
  delete_event: "schedule",
  remember_fact: "common",
  search_conversations: "common",
  web_search: "info",
};

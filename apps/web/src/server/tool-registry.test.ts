import { TOOL_DOMAINS } from "@jarvis/tools";
import { expect, it } from "vitest";
import { createMemoryTools } from "../../eval/memory-tools";
import { createChatRegistry } from "./tool-registry";

it("registers the ten chat tools in a fixed order, each with a domain", () => {
  const names = [...createChatRegistry(createMemoryTools({})).keys()];
  expect(names).toEqual([
    "get_current_time",
    "save_memo",
    "list_memos",
    "delete_memo",
    "create_event",
    "list_events",
    "delete_event",
    "remember_fact",
    "search_conversations",
    "web_search",
  ]);
  expect(Object.keys(TOOL_DOMAINS).toSorted()).toEqual(names.toSorted());
});

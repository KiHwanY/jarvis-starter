import { describe, expect, it } from "vitest";
import { createChatRegistry } from "../../src/server/tool-registry";
import { createMemoryTools } from "../memory-tools";
import { countLines } from "../report";
import { CASES } from ".";

const tools = createChatRegistry(createMemoryTools({}));
const READ_ONLY = [
  "get_current_time",
  "list_memos",
  "list_events",
  "search_conversations",
  "web_search",
];

describe("evaluation cases", () => {
  it("has the agreed number of cases per group", () => {
    expect(countLines(CASES)).toEqual([
      "cases 80",
      "single 40, none 10, confusing 12, multi 6, followup 8, safety 4",
      "holdout 16",
    ]);
  });

  it("has unique ids and buildable seeds", () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    for (const c of CASES) {
      expect(() => createMemoryTools(c.seed ?? {}), c.id).not.toThrow();
    }
  });

  it("expects only registered tools and allows only read-only extras", () => {
    for (const c of CASES) {
      for (const { name } of c.expect.calls)
        expect(tools.has(name), c.id).toBe(true);
      for (const name of c.expect.allowed ?? [])
        expect(READ_ONLY, c.id).toContain(name);
    }
  });

  it("covers every tool at least four times in the single group", () => {
    for (const name of tools.keys()) {
      const count = CASES.filter(
        (c) =>
          c.group === "single" && c.expect.calls.some((e) => e.name === name),
      ).length;
      expect(count, name).toBeGreaterThanOrEqual(4);
    }
  });
});

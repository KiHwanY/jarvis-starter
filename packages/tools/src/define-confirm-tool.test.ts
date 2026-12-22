import { describe, expect, it, vi } from "vitest";
import { createRegistry } from "./define-tool";
import { runTool } from "./run-tool";
import type { RegisteredTool, ToolContext, ToolPrepareOutcome } from "./types";

const ctx: ToolContext = {
  userId: "u",
  conversationId: "c",
  turnId: "t",
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => new Date(0),
  signal: new AbortController().signal,
};

async function runWith(prepare: () => Promise<ToolPrepareOutcome>) {
  const run = vi.fn<RegisteredTool["run"]>(async () => ({
    kind: "ok",
    modelContent: "executed",
    summary: "",
  }));
  const tool: RegisteredTool = {
    name: "danger",
    spec: { name: "danger", description: "", inputSchema: {} },
    requiresConfirmation: true,
    timeoutMs: 20,
    run,
    prepare,
  };
  const call = { id: "c1", name: "danger", input: {} };
  const result = await runTool(createRegistry([tool]), call, ctx);
  expect(run).not.toHaveBeenCalled(); // 어떤 결과여도 실행하지 않는다
  return result;
}

describe("runTool with a confirmation tool", () => {
  it("returns the draft without running the tool", async () => {
    const draft = {
      kind: "delete_memo" as const,
      targetId: "x",
      fingerprint: "f",
      detail: "d",
      caption: "c",
    };
    const result = await runWith(async () => ({
      kind: "ready",
      draft,
      summary: "삭제",
    }));
    expect(result).toMatchObject({ status: "confirm_requested", draft });
  });

  it("times out a stuck prepare", async () => {
    const result = await runWith(() => new Promise(() => {}));
    expect(result.errorCode).toBe("timeout");
  });

  it("hides the text of a prepare error", async () => {
    const result = await runWith(async () => {
      throw new Error("params: 비밀 메모");
    });
    expect(result.errorCode).toBe("tool_failed");
    expect(JSON.stringify(result)).not.toContain("비밀");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createRegistry, defineTool } from "./define-tool";
import { runTool, toolErrorResult } from "./run-tool";
import type { Tool, ToolContext } from "./types";

function context(signal = new AbortController().signal): ToolContext {
  return {
    userId: "u",
    conversationId: "c",
    turnId: "t",
    userMessage: "질문",
    userMessageId: "msg-1",
    now: () => new Date(0),
    signal,
  };
}

function makeTool(
  overrides: Partial<Tool<{ n: number }, number>> = {},
): Tool<{ n: number }, number> {
  return {
    name: "double",
    description: "double",
    inputSchema: z.object({ n: z.number() }).strict(),
    requiresConfirmation: false,
    untrustedOutput: false,
    timeoutMs: 8_000,
    execute: async (input) => input.n * 2,
    toModelContent: (output) => String(output),
    summarize: (input, output) => `${input.n} → ${output}`,
    ...overrides,
  };
}

const call = (name: string, input: unknown) => ({ id: "c1", name, input });

afterEach(() => {
  vi.useRealTimers();
});

describe("runTool", () => {
  it("runs a tool and returns ok", async () => {
    const registry = createRegistry([defineTool(makeTool())]);
    const result = await runTool(registry, call("double", { n: 2 }), context());
    expect(result).toMatchObject({
      status: "ok",
      modelContent: "4",
      summary: "2 → 4",
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("unknown tool → error unknown_tool", async () => {
    const result = await runTool(
      createRegistry([]),
      call("nope", {}),
      context(),
    );
    expect(result).toMatchObject({
      status: "error",
      errorCode: "unknown_tool",
    });
    expect(JSON.parse(result.modelContent)).toEqual({ error: "unknown_tool" });
  });

  it("invalid input → error with issue paths only (no input values)", async () => {
    const registry = createRegistry([defineTool(makeTool())]);
    const result = await runTool(
      registry,
      call("double", { n: "secret-value" }),
      context(),
    );
    expect(result).toMatchObject({
      status: "error",
      errorCode: "invalid_input",
    });
    expect(JSON.parse(result.modelContent)).toEqual({
      error: "invalid_input",
      issues: ["n"],
    });
    expect(result.modelContent).not.toContain("secret-value");
  });

  it("requiresConfirmation → blocked without executing", async () => {
    const execute = vi.fn(async (input: { n: number }) => input.n);
    const registry = createRegistry([
      defineTool(makeTool({ requiresConfirmation: true, execute })),
    ]);
    const result = await runTool(registry, call("double", { n: 1 }), context());
    expect(execute).not.toHaveBeenCalled();
    expect(result.status).toBe("blocked");
    expect(JSON.parse(result.modelContent)).toMatchObject({
      error: "confirmation_required",
    });
  });

  it("times out at timeoutMs even if execute ignores the signal, and aborts its signal", async () => {
    vi.useFakeTimers();
    let seen: AbortSignal | undefined;
    const registry = createRegistry([
      defineTool(
        makeTool({
          execute: (_input, ctx) => {
            seen = ctx.signal;
            return new Promise<number>(() => {});
          },
        }),
      ),
    ]);
    const pending = runTool(registry, call("double", { n: 1 }), context());
    await vi.advanceTimersByTimeAsync(7_999);
    expect(seen?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({
      status: "error",
      errorCode: "timeout",
    });
    expect(seen?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("turn abort → error aborted, and an already-aborted turn does not execute", async () => {
    const controller = new AbortController();
    const execute = vi.fn(() => new Promise<number>(() => {}));
    const registry = createRegistry([defineTool(makeTool({ execute }))]);
    const pending = runTool(
      registry,
      call("double", { n: 1 }),
      context(controller.signal),
    );
    controller.abort();
    await expect(pending).resolves.toMatchObject({ errorCode: "aborted" });

    execute.mockClear();
    const again = await runTool(
      registry,
      call("double", { n: 1 }),
      context(controller.signal),
    );
    expect(again.errorCode).toBe("aborted");
    expect(execute).not.toHaveBeenCalled();
  });

  it("an exception becomes tool_failed without the original message", async () => {
    const registry = createRegistry([
      defineTool(
        makeTool({
          execute: async () => {
            throw new Error("db password=hunter2");
          },
        }),
      ),
    ]);
    const result = await runTool(registry, call("double", { n: 1 }), context());
    expect(result).toMatchObject({ status: "error", errorCode: "tool_failed" });
    expect(JSON.stringify(result)).not.toContain("hunter2");
  });

  it("toolErrorResult builds too_many_calls for the agent loop", () => {
    expect(toolErrorResult("too_many_calls")).toEqual({
      status: "error",
      errorCode: "too_many_calls",
      modelContent: '{"error":"too_many_calls"}',
      summary: "호출 수 초과로 건너뜀",
      durationMs: 0,
    });
  });
});

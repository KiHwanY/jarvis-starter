import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createRegistry, defineTool } from "./define-tool";
import type { Tool, ToolContext } from "./types";

const ctx: ToolContext = {
  userId: "u",
  conversationId: "c",
  turnId: "t",
  userMessage: "질문",
  userMessageId: "msg-1",
  now: () => new Date(0),
  signal: new AbortController().signal,
};

function echoTool(
  overrides: Partial<Tool<{ text: string }, string>> = {},
): Tool<{ text: string }, string> {
  return {
    name: "echo",
    description: "echo",
    inputSchema: z.object({ text: z.string().min(1) }).strict(),
    requiresConfirmation: false,
    untrustedOutput: false,
    timeoutMs: 100,
    execute: async (input) => input.text.toUpperCase(),
    toModelContent: (output) => output,
    summarize: (input) => `echo · ${input.text}`,
    ...overrides,
  };
}

describe("defineTool", () => {
  it("exposes a JSON Schema spec without $schema", () => {
    const tool = defineTool(echoTool());
    expect(tool.spec).toEqual({
      name: "echo",
      description: "echo",
      inputSchema: {
        type: "object",
        properties: { text: { type: "string", minLength: 1 } },
        required: ["text"],
        additionalProperties: false,
      },
    });
  });

  it("validates input and runs execute → modelContent + summary", async () => {
    const tool = defineTool(echoTool());
    await expect(tool.run({ text: "hi" }, ctx)).resolves.toEqual({
      kind: "ok",
      modelContent: "HI",
      summary: "echo · hi",
    });
  });

  it("returns only issue paths for invalid input and does not execute", async () => {
    let executed = 0;
    const tool = defineTool(
      echoTool({
        execute: async (input) => {
          executed += 1;
          return input.text;
        },
      }),
    );
    await expect(tool.run({ text: "", extra: 1 }, ctx)).resolves.toEqual({
      kind: "invalid_input",
      paths: expect.arrayContaining(["text"]),
    });
    await expect(tool.run("not an object", ctx)).resolves.toEqual({
      kind: "invalid_input",
      paths: ["(root)"],
    });
    expect(executed).toBe(0);
  });

  it("wraps untrusted output", async () => {
    const tool = defineTool(echoTool({ untrustedOutput: true }));
    const result = await tool.run({ text: "<b>" }, ctx);
    expect(result).toMatchObject({ kind: "ok" });
    if (result.kind === "ok") {
      expect(result.modelContent).toMatch(/^<untrusted_data source="echo">/);
      expect(result.modelContent).toContain("‹B›");
    }
  });

  it("a requiresConfirmation tool is blocked even when run is called directly", async () => {
    let executed = 0;
    const tool = defineTool(
      echoTool({
        requiresConfirmation: true,
        execute: async (input) => {
          executed += 1;
          return input.text;
        },
      }),
    );
    await expect(tool.run({ text: "hi" }, ctx)).resolves.toEqual({
      kind: "blocked",
    });
    expect(executed).toBe(0);
  });

  it("rejects bad names and timeouts", () => {
    expect(() => defineTool(echoTool({ name: "Bad-Name" }))).toThrow();
    expect(() => defineTool(echoTool({ timeoutMs: 0 }))).toThrow();
  });

  it("createRegistry rejects duplicate names", () => {
    const tool = defineTool(echoTool());
    expect(createRegistry([tool]).get("echo")).toBe(tool);
    expect(() => createRegistry([tool, tool])).toThrow(/duplicate/);
  });
});

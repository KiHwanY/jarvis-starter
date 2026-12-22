import type { ToolSpec } from "@jarvis/llm";
import { z } from "zod";
import type { RegisteredTool, Tool, ToolRegistry } from "./types";
import { wrapUntrusted } from "./untrusted";

const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;

/** 메시지 원문 대신 경로만 돌려준다(입력 값이 메시지에 섞이지 않게). */
export function issuePaths(error: z.ZodError): string[] {
  return error.issues.map((issue) =>
    issue.path.length === 0 ? "(root)" : issue.path.map(String).join("."),
  );
}

/** 이름·타임아웃을 확인하고 LLM 에 알릴 정의를 만든다. */
export function toToolSpec(tool: {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  timeoutMs: number;
}): ToolSpec {
  if (!TOOL_NAME.test(tool.name)) {
    throw new Error(`defineTool: invalid tool name "${tool.name}"`);
  }
  if (!Number.isInteger(tool.timeoutMs) || tool.timeoutMs <= 0) {
    throw new Error(`defineTool: invalid timeoutMs for "${tool.name}"`);
  }
  // 모델이 보낼 입력 형태(io: "input")를 JSON Schema 로 알린다. $schema 키는 공급자에 불필요하다.
  const { $schema: _ignored, ...inputSchema } = z.toJSONSchema(
    tool.inputSchema,
    { io: "input" },
  );
  return { name: tool.name, description: tool.description, inputSchema };
}

/**
 * Tool<I, O> 를 제네릭 없는 RegisteredTool 로 바꾼다. Zod 검증·실행·결과 변환은
 * 타입이 살아 있는 이 클로저 안에서 끝내고, 바깥에는 문자열만 내보낸다.
 */
export function defineTool<I, O>(tool: Tool<I, O>): RegisteredTool {
  return {
    name: tool.name,
    spec: toToolSpec(tool),
    requiresConfirmation: tool.requiresConfirmation,
    timeoutMs: tool.timeoutMs,
    async run(rawInput, ctx) {
      if (tool.requiresConfirmation) return { kind: "blocked" };
      const parsed = tool.inputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return { kind: "invalid_input", paths: issuePaths(parsed.error) };
      }
      const output = await tool.execute(parsed.data, ctx);
      const content = tool.toModelContent(output);
      return {
        kind: "ok",
        modelContent: tool.untrustedOutput
          ? wrapUntrusted(tool.name, content)
          : content,
        summary: tool.summarize(parsed.data, output),
      };
    },
  };
}

/** 이름이 겹치면 throw. */
export function createRegistry(tools: readonly RegisteredTool[]): ToolRegistry {
  const registry = new Map<string, RegisteredTool>();
  for (const tool of tools) {
    if (registry.has(tool.name)) {
      throw new Error(`createRegistry: duplicate tool "${tool.name}"`);
    }
    registry.set(tool.name, tool);
  }
  return registry;
}

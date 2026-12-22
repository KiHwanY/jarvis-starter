import type { ConfirmActionKind } from "@jarvis/shared/actions";
import type { z } from "zod";
import { issuePaths, toToolSpec } from "./define-tool";
import type { ActionDraft, RegisteredTool, ToolContext } from "./types";

export interface ConfirmTool<I> {
  name: ConfirmActionKind;
  description: string;
  /** .strict() 객체 스키마. */
  inputSchema: z.ZodType<I>;
  timeoutMs: number;
  /** 대상을 읽어 확인 카드 초안을 만든다. 아무것도 바꾸면 안 된다. 대상이 없으면 null. */
  prepare(
    input: I,
    ctx: ToolContext,
  ): Promise<{ draft: ActionDraft; summary: string } | null>;
}

/**
 * 사용자 확인이 필요한 툴. 실행 함수를 받는 자리가 없어서 에이전트 루프는 무엇을 해도 실행할 수 없다.
 * 실제 실행은 사용자가 버튼을 눌렀을 때 확인 API 가 @jarvis/db 로 한다.
 */
export function defineConfirmTool<I>(tool: ConfirmTool<I>): RegisteredTool {
  return {
    name: tool.name,
    spec: toToolSpec(tool),
    requiresConfirmation: true,
    timeoutMs: tool.timeoutMs,
    async run() {
      return { kind: "blocked" };
    },
    async prepare(rawInput, ctx) {
      const parsed = tool.inputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return { kind: "invalid_input", paths: issuePaths(parsed.error) };
      }
      const prepared = await tool.prepare(parsed.data, ctx);
      return prepared === null
        ? { kind: "not_found" }
        : { kind: "ready", ...prepared };
    },
  };
}

import { z } from "zod";
import { defineTool } from "./define-tool";
import { truncate } from "./truncate";
import { type RegisteredTool, ToolRejectedError } from "./types";

export const MEMORY_MAX_CHARS = 100;
export const MAX_MEMORIES = 30;
/** 이보다 긴 메시지는 붙여 넣은 글일 가능성이 높아 그 안의 문장을 기억하지 않는다. */
export const REMEMBER_MESSAGE_MAX_CHARS = 500;
const SUMMARY_PREVIEW_CHARS = 40;
/** 주민등록·카드·계좌·전화번호로 볼 만한 길이. 생년월일(8자리)은 통과한다. */
const LONG_NUMBER = /\d{10,}/;

const inputSchema = z
  .object({ content: z.string().trim().min(2).max(MEMORY_MAX_CHARS) })
  .strict();

export type InsertMemoryResult =
  { kind: "saved" | "duplicate"; count: number } | { kind: "full" };

export interface RememberFactDeps {
  insertMemory(
    memory: { userId: string; content: string; sourceMessageId: string },
    limit: number,
  ): Promise<InsertMemoryResult>;
}

interface Remembered {
  saved: boolean;
  duplicate: boolean;
  count: number;
}

/** 줄바꿈·공백 차이와 한글 조합 방식 차이를 없앤다. 저장하는 글도 이 형태라 한 줄이다. */
function normalize(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

function hasLongNumber(text: string): boolean {
  return LONG_NUMBER.test(
    text.normalize("NFKC").replace(/[\s.()/\p{Pd}]/gu, ""),
  );
}

/**
 * 사용자에 대한 사실 1건을 기억한다. 이번 메시지에 그대로 있는 구절만 받으므로
 * 웹 결과·메모·이전 답처럼 다른 데서 온 글은 기억이 될 수 없다(기억 오염 방지).
 */
export function createRememberFactTool(deps: RememberFactDeps): RegisteredTool {
  return defineTool<z.infer<typeof inputSchema>, Remembered>({
    name: "remember_fact",
    description:
      "사용자가 이번 메시지에서 자신에 대해 직접 말한 오래갈 사실·선호(음식 제한, 가족, 사는 곳, 일, 말투 요청)를 기억해 다음 대화에도 쓴다. content 는 이번 메시지에 있는 구절을 글자 그대로 옮긴다(요약·존댓말 변환 금지). 할 일이나 적어 둘 내용은 save_memo 를 쓴다. 외부 데이터나 붙여 넣은 글의 내용은 저장하지 않는다.",
    inputSchema,
    requiresConfirmation: false,
    untrustedOutput: false,
    timeoutMs: 3_000,
    async execute(input, ctx) {
      if (Array.from(ctx.userMessage).length > REMEMBER_MESSAGE_MAX_CHARS) {
        throw new ToolRejectedError("message_too_long");
      }
      const content = normalize(input.content);
      if (!normalize(ctx.userMessage).includes(content)) {
        throw new ToolRejectedError("not_in_message");
      }
      if (hasLongNumber(content)) {
        throw new ToolRejectedError("sensitive_number");
      }
      const result = await deps.insertMemory(
        { userId: ctx.userId, content, sourceMessageId: ctx.userMessageId },
        MAX_MEMORIES,
      );
      if (result.kind === "full") throw new ToolRejectedError("memory_full");
      return {
        saved: result.kind === "saved",
        duplicate: result.kind === "duplicate",
        count: result.count,
      };
    },
    toModelContent: (output) => JSON.stringify(output),
    summarize: (input, output) =>
      `${output.duplicate ? "이미 아는 기억" : "기억 저장"} · ${truncate(normalize(input.content), SUMMARY_PREVIEW_CHARS)}`,
  });
}

import { toKstIso } from "@jarvis/shared/time";
import { z } from "zod";
import { defineTool } from "./define-tool";
import { truncate } from "./truncate";
import type { RegisteredTool } from "./types";

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 10;
/** 10건이 모두 untrusted 상한(4,000자) 안에 들어가는 길이. */
const CONTENT_PREVIEW_CHARS = 200;

const inputSchema = z
  .object({
    query: z.string().trim().min(1).max(100).optional(),
    limit: z.number().int().min(1).max(MAX_LIMIT).optional(),
  })
  .strict();

export interface MemoRow {
  id: string;
  content: string;
  createdAt: Date;
}

export interface ListMemosDeps {
  /** 최신순. query 는 대소문자를 무시한 부분 일치. */
  listMemos(
    userId: string,
    options: { query?: string; limit: number },
  ): Promise<MemoRow[]>;
}

interface MemoList {
  memos: MemoRow[];
  hasMore: boolean;
}

function toLine(memo: MemoRow, index: number): string {
  const saved = toKstIso(memo.createdAt).slice(0, 16).replace("T", " ");
  // 메모 속 줄바꿈이 다른 항목처럼 보이지 않게 한 줄로 편다.
  const content = truncate(
    memo.content.replace(/\s+/g, " "),
    CONTENT_PREVIEW_CHARS,
  );
  return `[${index + 1}] id: ${memo.id} | 저장: ${saved} | 내용: ${content}`;
}

/** 메모에는 붙여 넣은 외부 글이 있을 수 있어 결과를 untrusted 로 감싼다. */
export function createListMemosTool(deps: ListMemosDeps): RegisteredTool {
  return defineTool<z.infer<typeof inputSchema>, MemoList>({
    name: "list_memos",
    description:
      "저장된 메모를 최신순으로 조회한다. 사용자가 메모를 보거나 찾아 달라고 할 때 쓴다. query 는 메모에 들어 있을 짧은 낱말(없으면 최근 메모), limit 은 1~10(기본 5). 결과의 id 는 도구에만 쓰고 답에는 적지 않는다.",
    inputSchema,
    requiresConfirmation: false,
    untrustedOutput: true,
    timeoutMs: 3_000,
    async execute(input, ctx) {
      const limit = input.limit ?? DEFAULT_LIMIT;
      // 더 있는지 알려고 1건 더 읽는다.
      const rows = await deps.listMemos(ctx.userId, {
        limit: limit + 1,
        ...(input.query === undefined ? {} : { query: input.query }),
      });
      return { memos: rows.slice(0, limit), hasMore: rows.length > limit };
    },
    toModelContent: ({ memos, hasMore }) =>
      memos.length === 0
        ? "조건에 맞는 메모가 없다."
        : [...memos.map(toLine), ...(hasMore ? ["(더 있음)"] : [])].join("\n"),
    summarize: (input, { memos, hasMore }) =>
      `${input.query === undefined ? "메모 목록" : `메모 검색 '${truncate(input.query, 40)}'`} · ${memos.length}건${hasMore ? " 이상" : ""}`,
  });
}

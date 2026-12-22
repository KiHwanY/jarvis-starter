import { formatKst, parseKstLocal, toKstIso } from "@jarvis/shared/time";
import { z } from "zod";
import { defineTool } from "./define-tool";
import { DAY_MS } from "./event-time";
import type { RegisteredTool } from "./types";

/** 5건이 모두 untrusted 상한(4,000자) 안에 들어가는 개수와 글 길이. */
export const MAX_FOUND_TURNS = 5;
const EXCERPT_CHARS = 300;
/** 찾은 낱말 앞에 남길 글자 수. */
const EXCERPT_LEAD_CHARS = 80;

function dayStart(text: string): Date | null {
  const parsed = parseKstLocal(text);
  return parsed?.allDay ? parsed.at : null;
}

const day = z.string().refine((v) => dayStart(v) !== null);

const inputSchema = z
  .object({
    query: z.string().trim().min(1).max(200),
    keywords: z.array(z.string().trim().min(1).max(30)).max(5).optional(),
    from: day.optional(),
    to: day.optional(),
  })
  .strict()
  .refine(({ from, to }) => !from || !to || from <= to, { path: ["to"] });

export interface FoundTurn {
  askedAt: Date;
  userText: string;
  assistantText: string;
}

export interface SearchConversationsDeps {
  search(
    options: {
      userId: string;
      excludeConversationId: string;
      query: string;
      keywords: readonly string[];
      /** [from, to) */
      from?: Date;
      to?: Date;
      limit: number;
    },
    signal: AbortSignal,
  ): Promise<{
    turns: FoundTurn[];
    mode: "semantic" | "keyword";
    /** 아직 검색 준비가 안 된 오래된 대화가 있는지. */
    incomplete: boolean;
  }>;
}

interface SearchOutput {
  turns: FoundTurn[];
  mode: "semantic" | "keyword";
  incomplete: boolean;
  keywords: readonly string[];
}

/** 한 줄로 펴고, 길면 찾은 낱말이 보이는 부분을 잘라 낸다. */
function excerpt(text: string, keywords: readonly string[]): string {
  const line = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(line);
  if (chars.length <= EXCERPT_CHARS) return line;
  const lower = line.toLowerCase();
  const hits = keywords
    .map((word) => lower.indexOf(word.toLowerCase()))
    .filter((index) => index >= 0);
  const hit =
    hits.length === 0 ? 0 : Array.from(line.slice(0, Math.min(...hits))).length;
  const start = Math.min(
    Math.max(0, hit - EXCERPT_LEAD_CHARS),
    chars.length - EXCERPT_CHARS,
  );
  const end = start + EXCERPT_CHARS;
  return `${start > 0 ? "…" : ""}${chars.slice(start, end).join("")}${end < chars.length ? "…" : ""}`;
}

/** 'M/D' (KST). */
function shortDay(date: Date): string {
  const [, month, dayOfMonth] = toKstIso(date).slice(0, 10).split("-");
  return `${Number(month)}/${Number(dayOfMonth)}`;
}

/** 지난 대화를 찾는다. 예전 답에 웹 검색 내용이 있을 수 있어 결과를 untrusted 로 감싼다. */
export function createSearchConversationsTool(
  deps: SearchConversationsDeps,
): RegisteredTool {
  return defineTool<z.infer<typeof inputSchema>, SearchOutput>({
    name: "search_conversations",
    description:
      "사용자와 나눈 지난 대화를 찾는다(최대 5건, 지금 대화는 제외). 사용자가 예전에 한 말이나 지난 대화 내용을 물을 때 쓴다. query 는 찾는 내용을 설명한 문장. keywords 는 그 대화에 실제로 나왔을 짧은 낱말 1~5개로, 조사를 빼고 비슷한 말도 함께 넣는다(예: 여행, 휴가, 숙소). from·to 는 YYYY-MM-DD(한국 시간, to 날짜까지 포함)이고 사용자가 때를 말했을 때만 넣는다. '어제 무슨 얘기 했지'처럼 때만 물으면 keywords 없이 기간만 넣는다. 메모는 list_memos, 일정은 list_events 로 찾는다.",
    inputSchema,
    requiresConfirmation: false,
    untrustedOutput: true,
    timeoutMs: 8_000,
    async execute(input, ctx) {
      const keywords = input.keywords ?? [];
      const from = input.from === undefined ? null : dayStart(input.from);
      const to = input.to === undefined ? null : dayStart(input.to);
      const result = await deps.search(
        {
          userId: ctx.userId,
          excludeConversationId: ctx.conversationId,
          query: input.query,
          keywords,
          limit: MAX_FOUND_TURNS,
          ...(from === null ? {} : { from }),
          ...(to === null ? {} : { to: new Date(to.getTime() + DAY_MS) }),
        },
        ctx.signal,
      );
      return { ...result, keywords };
    },
    toModelContent: ({ turns, incomplete, keywords }) =>
      [
        ...(turns.length === 0
          ? ["찾은 지난 대화가 없다."]
          : turns.map(
              (turn, i) =>
                `[${i + 1}] ${formatKst(turn.askedAt)} | 사용자: ${excerpt(turn.userText, keywords)} | 자비스: ${excerpt(turn.assistantText, keywords)}`,
            )),
        ...(incomplete ? ["(오래된 대화 일부는 아직 검색되지 않는다.)"] : []),
      ].join("\n"),
    summarize: (_input, { turns, mode }) => {
      const days = [...new Set(turns.map((turn) => shortDay(turn.askedAt)))];
      return `지난 대화 검색 · ${turns.length}건${days.length === 0 ? "" : ` (${days.join(", ")})`}${mode === "keyword" ? " · 낱말 검색" : ""}`;
    },
  });
}

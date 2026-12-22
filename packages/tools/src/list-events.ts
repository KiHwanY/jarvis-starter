import { parseKstLocal, toKstIso } from "@jarvis/shared/time";
import { z } from "zod";
import { defineTool } from "./define-tool";
import { DAY_MS, type EventTime, formatEventTime } from "./event-time";
import { truncate } from "./truncate";
import type { RegisteredTool } from "./types";

const DEFAULT_DAYS = 7;
const MAX_DAYS = 92;
/** 15건이 모두 untrusted 상한(4,000자) 안에 들어가는 개수와 제목 길이. */
const MAX_EVENTS = 15;
const TITLE_PREVIEW_CHARS = 80;

function dayStart(text: string): Date | null {
  const parsed = parseKstLocal(text);
  return parsed?.allDay ? parsed.at : null;
}

const day = z.string().refine((v) => dayStart(v) !== null);

const inputSchema = z
  .object({
    from: day.optional(),
    to: day.optional(),
    query: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .refine(
    ({ from, to }) => {
      if (from === undefined || to === undefined) return true;
      const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
      return days >= 1 && days <= MAX_DAYS;
    },
    { path: ["to"] },
  );

export interface EventRow extends EventTime {
  id: string;
  title: string;
}

export interface ListEventsDeps {
  /** [from, to) 와 겹치는 일정을 시작순으로. query 는 대소문자를 무시한 제목 부분 일치. */
  listEvents(
    userId: string,
    options: { from: Date; to: Date; query?: string; limit: number },
  ): Promise<EventRow[]>;
}

interface EventList {
  events: EventRow[];
  hasMore: boolean;
  /** 실제로 조회한 첫날과 마지막 날. */
  range: string;
}

const toDay = (date: Date) => toKstIso(date).slice(0, 10);

/** 생략한 값을 채운 조회 기간. first·last 는 KST 00:00 이고 last 날까지 포함한다. */
function resolveRange(
  input: z.infer<typeof inputSchema>,
  now: Date,
): { first: Date; last: Date } {
  const today = dayStart(toDay(now)) ?? now;
  const to = input.to === undefined ? null : dayStart(input.to);
  const from = input.from === undefined ? null : dayStart(input.from);
  // to 만 있고 과거면 그날 하루를 조회한다.
  const first = from ?? (to !== null && to < today ? to : today);
  const days = input.query === undefined ? DEFAULT_DAYS : MAX_DAYS;
  const defaultLast = new Date(first.getTime() + (days - 1) * DAY_MS);
  const limit = new Date(first.getTime() + (MAX_DAYS - 1) * DAY_MS);
  const last = to ?? defaultLast;
  return { first, last: last > limit ? limit : last };
}

function toLine(event: EventRow, index: number): string {
  // 제목 속 줄바꿈이 다른 항목처럼 보이지 않게 한 줄로 편다.
  const title = truncate(event.title.replace(/\s+/g, " "), TITLE_PREVIEW_CHARS);
  return `[${index + 1}] id: ${event.id} | 일시: ${formatEventTime(event)} | 제목: ${title}`;
}

/** 제목에는 붙여 넣은 외부 글이 있을 수 있어 결과를 untrusted 로 감싼다. */
export function createListEventsTool(deps: ListEventsDeps): RegisteredTool {
  return defineTool<z.infer<typeof inputSchema>, EventList>({
    name: "list_events",
    description:
      "저장된 일정을 시작순으로 조회한다(한국 시간, 최대 15건). from·to 는 YYYY-MM-DD 이고 to 날짜까지 포함하며 최대 92일이다. 생략하면 오늘부터 7일, query 가 있으면 오늘부터 92일을 찾는다. 지난 일정은 from 을 과거로 넣어야 나온다. query 는 제목에 들어 있을 짧은 낱말. 결과의 id 는 도구에만 쓰고 답에는 적지 않는다.",
    inputSchema,
    requiresConfirmation: false,
    untrustedOutput: true,
    timeoutMs: 3_000,
    async execute(input, ctx) {
      const { first, last } = resolveRange(input, ctx.now());
      // 더 있는지 알려고 1건 더 읽는다.
      const rows = await deps.listEvents(ctx.userId, {
        from: first,
        to: new Date(last.getTime() + DAY_MS),
        limit: MAX_EVENTS + 1,
        ...(input.query === undefined ? {} : { query: input.query }),
      });
      return {
        events: rows.slice(0, MAX_EVENTS),
        hasMore: rows.length > MAX_EVENTS,
        range: `${toDay(first)} ~ ${toDay(last)}`,
      };
    },
    toModelContent: ({ events, hasMore, range }) =>
      [
        `조회 기간: ${range}`,
        ...(events.length === 0
          ? ["조건에 맞는 일정이 없다."]
          : events.map(toLine)),
        ...(hasMore ? ["(더 있음)"] : []),
      ].join("\n"),
    summarize: (input, { events, hasMore, range }) =>
      `${input.query === undefined ? "일정 목록" : `일정 검색 '${truncate(input.query, 40)}'`} · ${range} · ${events.length}건${hasMore ? " 이상" : ""}`,
  });
}

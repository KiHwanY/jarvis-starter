import "server-only";
import { and, asc, count, eq, gt, gte, lt, or, sql } from "drizzle-orm";
import { db } from "./client";
import { eventFingerprint } from "./fingerprint";
import { type CalendarEvent, events } from "./schema";

type EventRow = Pick<
  CalendarEvent,
  "id" | "title" | "allDay" | "startsAt" | "endsAt"
>;

const eventColumns = {
  id: events.id,
  title: events.title,
  allDay: events.allDay,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
};

/** 일정 1건 저장. 종일이면 endsAt 은 마지막 날 다음 날 00:00(KST)이다. */
export async function insertEvent(event: {
  userId: string;
  conversationId: string;
  title: string;
  allDay: boolean;
  startsAt: Date;
  endsAt: Date | null;
}): Promise<{ id: string }> {
  const [row] = await db
    .insert(events)
    .values(event)
    .returning({ id: events.id });
  if (row === undefined) throw new Error("event insert returned no row");
  return row;
}

/** [from, to) 와 겹치는 일정을 시작순으로. 여러 날에 걸친 일정과 종료가 없는 일정도 포함한다. */
export function listEvents(
  userId: string,
  options: { from: Date; to: Date; query?: string; limit: number },
): Promise<EventRow[]> {
  const { from, to, query, limit } = options;
  return db
    .select(eventColumns)
    .from(events)
    .where(
      and(
        eq(events.userId, userId),
        lt(events.startsAt, to),
        or(gte(events.startsAt, from), gt(events.endsAt, from)),
        query === undefined
          ? undefined
          : sql`position(lower(${query}) in lower(${events.title})) > 0`,
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(limit);
}

/** 시각이 있는 일정끼리만 센다. 종료가 없으면 1분짜리로 본다. 맞닿은 일정(16:00 끝, 16:00 시작)은 겹치지 않는다. */
export async function countOverlaps(
  userId: string,
  range: { startsAt: Date; endsAt: Date | null },
): Promise<number> {
  const end = range.endsAt ?? new Date(range.startsAt.getTime() + 60_000);
  const [row] = await db
    .select({ count: count() })
    .from(events)
    .where(
      and(
        eq(events.userId, userId),
        eq(events.allDay, false),
        lt(events.startsAt, end),
        gt(
          sql`coalesce(${events.endsAt}, ${events.startsAt} + interval '1 minute')`,
          sql`${range.startsAt.toISOString()}::timestamptz`,
        ),
      ),
    );
  return row?.count ?? 0;
}

/** 소유자가 다르거나 없으면 null. fingerprint 는 확인 카드의 대상이 그대로인지 비교할 때 쓴다. */
export async function findEvent(
  userId: string,
  id: string,
): Promise<(EventRow & { fingerprint: string }) | null> {
  const [row] = await db
    .select(eventColumns)
    .from(events)
    .where(and(eq(events.id, id), eq(events.userId, userId)));
  return row === undefined
    ? null
    : { ...row, fingerprint: eventFingerprint(row) };
}

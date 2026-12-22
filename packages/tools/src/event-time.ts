import { formatKst, formatKstDate } from "@jarvis/shared/time";

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface EventTime {
  allDay: boolean;
  startsAt: Date;
  /** 종일이면 마지막 날 다음 날 00:00(KST). 종료를 말하지 않았으면 null. */
  endsAt: Date | null;
}

/** 예: "2026년 12월 24일 (목) 오후 3:00 ~ 오후 4:00", "2026년 12월 24일 (목) 종일". */
export function formatEventTime({
  allDay,
  startsAt,
  endsAt,
}: EventTime): string {
  if (allDay) {
    const first = formatKstDate(startsAt);
    const last =
      endsAt === null
        ? first
        : formatKstDate(new Date(endsAt.getTime() - DAY_MS));
    return first === last ? `${first} 종일` : `${first} ~ ${last} 종일`;
  }
  const start = formatKst(startsAt);
  if (endsAt === null) return start;
  const end = formatKst(endsAt);
  const day = formatKstDate(startsAt);
  return formatKstDate(endsAt) === day
    ? `${start} ~ ${end.slice(day.length + 1)}`
    : `${start} ~ ${end}`;
}

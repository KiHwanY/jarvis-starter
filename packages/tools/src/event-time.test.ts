import { expect, it } from "vitest";
import { formatEventTime } from "./event-time";

const at = (text: string) => new Date(`${text}:00+09:00`);

it.each([
  [false, "2026-12-24T15:00", null, "2026년 12월 24일 (목) 오후 3:00"],
  [
    false,
    "2026-12-24T11:00",
    "2026-12-24T13:30",
    "2026년 12월 24일 (목) 오전 11:00 ~ 오후 1:30",
  ],
  [
    false,
    "2026-12-24T23:00",
    "2026-12-25T01:00",
    "2026년 12월 24일 (목) 오후 11:00 ~ 2026년 12월 25일 (금) 오전 1:00",
  ],
  [true, "2026-12-24T00:00", "2026-12-25T00:00", "2026년 12월 24일 (목) 종일"],
  [
    true,
    "2026-12-24T00:00",
    "2026-12-26T00:00",
    "2026년 12월 24일 (목) ~ 2026년 12월 25일 (금) 종일",
  ],
])("종일 %s, %s ~ %s", (allDay, start, end, expected) => {
  expect(
    formatEventTime({
      allDay,
      startsAt: at(start),
      endsAt: end === null ? null : at(end),
    }),
  ).toBe(expected);
});

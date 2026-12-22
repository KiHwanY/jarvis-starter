/** 사용자 시간대. 사용자별 설정은 로그인 도입 때 다룬다(2단계 설계). */
export const USER_TIME_ZONE = "Asia/Seoul";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000; // 현재의 Asia/Seoul. 과거(1961년 이전, 1987~88년)의 다른 오프셋은 쓰지 않는다

/** 'YYYY-MM-DDTHH:mm:ss+09:00' (초 단위, KST). */
export function toKstIso(date: Date): string {
  const shifted = toShifted(date).toISOString();
  return `${shifted.slice(0, 19)}+09:00`;
}

/** 저장·해석과 표시가 어긋나지 않게 표시도 +09:00 고정으로 한다. */
const toShifted = (date: Date) => new Date(date.getTime() + KST_OFFSET_MS);

const displayFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "UTC", // toShifted 로 9시간을 더해 넘긴다
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** 화면·툴 출력용 한국어 표기. 예: '2026년 12월 21일 (월) 오후 2:03'. ICU 버전 차이를 피하려고 parts 로 조립한다. */
export function formatKst(date: Date): string {
  const parts = new Map(
    displayFormat.formatToParts(toShifted(date)).map((p) => [p.type, p.value]),
  );
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? "";
  return `${get("year")}년 ${get("month")}월 ${get("day")}일 (${get("weekday")}) ${get("dayPeriod")} ${get("hour")}:${get("minute")}`;
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "UTC", // toShifted 로 9시간을 더해 넘긴다
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
});

/** 날짜만. 예: '2026년 12월 21일 (월)'. */
export function formatKstDate(date: Date): string {
  const parts = new Map(
    dateFormat.formatToParts(toShifted(date)).map((p) => [p.type, p.value]),
  );
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? "";
  return `${get("year")}년 ${get("month")}월 ${get("day")}일 (${get("weekday")})`;
}

/** 1900~2999년. 이보다 이르거나 늦은 해는 입력 실수로 본다. */
const KST_LOCAL = /^((?:19|2\d)\d{2}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/;

/**
 * 'YYYY-MM-DD'(종일) 또는 'YYYY-MM-DDTHH:mm' 을 KST 로 읽는다. 종일이면 at 은 그날 00:00.
 * 형식이 다르거나(오프셋·초 포함) 2월 30일처럼 없는 날짜·시각이면 null.
 */
export function parseKstLocal(
  text: string,
): { at: Date; allDay: boolean } | null {
  const match = KST_LOCAL.exec(text);
  if (match === null) return null;
  const [, day, time] = match;
  const local = `${day}T${time ?? "00:00"}:00+09:00`;
  const at = new Date(local);
  // Date 는 02-30 을 03-02 로 넘기므로 되돌려 비교한다.
  if (Number.isNaN(at.getTime()) || toKstIso(at) !== local) return null;
  return { at, allDay: time === undefined };
}

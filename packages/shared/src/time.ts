/** 사용자 시간대. 사용자별 설정은 로그인 도입 때 다룬다(2단계 설계). */
export const USER_TIME_ZONE = "Asia/Seoul";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000; // Asia/Seoul 은 서머타임이 없어 +09:00 고정

/** 'YYYY-MM-DDTHH:mm:ss+09:00' (초 단위, KST). */
export function toKstIso(date: Date): string {
  const shifted = new Date(date.getTime() + KST_OFFSET_MS).toISOString();
  return `${shifted.slice(0, 19)}+09:00`;
}

const displayFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: USER_TIME_ZONE,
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
    displayFormat.formatToParts(date).map((p) => [p.type, p.value]),
  );
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? "";
  return `${get("year")}년 ${get("month")}월 ${get("day")}일 (${get("weekday")}) ${get("dayPeriod")} ${get("hour")}:${get("minute")}`;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000; // Asia/Seoul 은 서머타임이 없어 +09:00 고정

/** 주어진 시각의 Asia/Seoul 날짜를 'YYYY-MM-DD' 로 돌려준다(일일 사용량 경계, Q4). */
export function kstDay(at: Date = new Date()): string {
  return new Date(at.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

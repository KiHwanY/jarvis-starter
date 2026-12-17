/** 1단계 임시 단일 사용자(Q5). 마이그레이션 0002 가 이 id 로 users 행을 넣는다. 로그인 도입 시 getCurrentUserId 만 교체한다. */
export const DEFAULT_USER_ID = "00000000-0000-4000-8000-000000000001";

export function getCurrentUserId(): string {
  return DEFAULT_USER_ID;
}

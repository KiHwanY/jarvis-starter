/** 코드 포인트 기준으로 자르고, 잘렸으면 끝에 … 를 붙인다. */
export function truncate(text: string, maxChars: number): string {
  const chars = Array.from(text);
  return chars.length <= maxChars
    ? text
    : `${chars.slice(0, maxChars).join("")}…`;
}

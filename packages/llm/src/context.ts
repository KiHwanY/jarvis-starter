import type { ChatMessage } from "./types";

/**
 * 답이 저장되지 않은 요청(사용자가 중지했거나 오류로 끝남) 뒤에 넣는 표시. 뜻은 시스템 프롬프트가 설명한다.
 * 도구가 이미 실행됐을 수 있으므로 "처리하지 않았다"고 단정하지 않는다.
 */
export const INTERRUPTED_REPLY = "[답변이 중단된 요청]";

export interface ContextLimits {
  maxMessages?: number;
  maxChars?: number;
}

/**
 * LLM 에 보낼 대화 맥락을 만든다(Q3).
 * 1. 최근 maxMessages(기본 20)개만 남긴다.
 * 2. 뒤에서부터 글자 수를 더해 maxChars(기본 24,000)를 넘기 전까지만 남긴다(마지막 메시지는 항상 포함).
 * 3. user 가 연속되면 앞의 것은 답이 없는 요청이다. 다음 말과 합쳐져 실행되지 않게 사이에 INTERRUPTED_REPLY 를 넣는다(위 제한에는 세지 않는다).
 *    assistant 가 연속되면 "\n\n" 으로 합친다.
 * 4. 첫 메시지가 user 가 되도록 앞쪽 assistant 를 제거한다.
 */
export function buildContext(
  history: readonly ChatMessage[],
  limits: ContextLimits = {},
): ChatMessage[] {
  const maxMessages = limits.maxMessages ?? 20;
  const maxChars = limits.maxChars ?? 24_000;

  const recent = history.slice(-maxMessages);
  const kept: ChatMessage[] = [];
  let chars = 0;
  for (let i = recent.length - 1; i >= 0; i--) {
    const message = recent[i];
    if (message === undefined) continue;
    if (kept.length > 0 && chars + message.content.length > maxChars) break;
    chars += message.content.length;
    kept.unshift(message);
  }

  const merged: ChatMessage[] = [];
  for (const message of kept) {
    const last = merged.at(-1);
    if (last?.role === "assistant" && message.role === "assistant") {
      last.content = `${last.content}\n\n${message.content}`;
      continue;
    }
    if (last?.role === "user" && message.role === "user") {
      merged.push({ role: "assistant", content: INTERRUPTED_REPLY });
    }
    merged.push({ role: message.role, content: message.content });
  }

  while (merged[0]?.role === "assistant") {
    merged.shift();
  }
  return merged;
}

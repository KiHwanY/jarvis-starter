import type { ChatMessage } from "./types";

export interface ContextLimits {
  maxMessages?: number;
  maxChars?: number;
}

/**
 * LLM 에 보낼 대화 맥락을 만든다(Q3).
 * 1. 최근 maxMessages(기본 20)개만 남긴다.
 * 2. 뒤에서부터 글자 수를 더해 maxChars(기본 24,000)를 넘기 전까지만 남긴다(마지막 메시지는 항상 포함).
 * 3. 연속된 같은 role 은 "\n\n" 으로 합친다(부분 응답 폐기로 user 가 연속될 수 있음).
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
    if (last !== undefined && last.role === message.role) {
      last.content = `${last.content}\n\n${message.content}`;
    } else {
      merged.push({ role: message.role, content: message.content });
    }
  }

  while (merged[0]?.role === "assistant") {
    merged.shift();
  }
  return merged;
}

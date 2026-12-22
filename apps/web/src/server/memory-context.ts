import { toKstIso } from "@jarvis/shared/time";
import { wrapUntrusted } from "@jarvis/tools";

export interface MemoryItem {
  content: string;
  createdAt: Date;
}

/**
 * 기억 목록을 LLM 에 넘길 글로 만든다. 사용자가 붙여 넣은 글이 섞였을 수 있어 시스템 프롬프트가 아니라
 * 데이터로 감싸 넘긴다. 0건이면 undefined(아무것도 넘기지 않는다).
 */
export function buildMemoryContext(
  memories: readonly MemoryItem[],
): string | undefined {
  if (memories.length === 0) return undefined;
  return wrapUntrusted(
    "user_memory",
    memories
      .map((m) => `- [${toKstIso(m.createdAt).slice(0, 10)}] ${m.content}`)
      .join("\n"),
  );
}

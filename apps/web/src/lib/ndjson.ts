import { type ChatStreamEvent, chatStreamEventSchema } from "./chat-types";

/**
 * 청크 단위로 들어오는 NDJSON 텍스트를 줄 단위 이벤트로 바꾼다(순수).
 * 줄이 청크 중간에서 끊겨도 다음 청크와 이어 붙인다. 빈 줄·깨진 JSON·스키마에 맞지 않는 줄은 버린다.
 */
export function createNdjsonParser() {
  let buffer = "";

  function parseLine(line: string): ChatStreamEvent[] {
    const trimmed = line.trim();
    if (trimmed === "") return [];
    let value: unknown;
    try {
      value = JSON.parse(trimmed);
    } catch {
      return []; // 깨진 줄은 무시
    }
    const parsed = chatStreamEventSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  }

  return {
    /** 청크를 넣고, 완성된 줄에서 나온 이벤트를 돌려준다. */
    push(chunk: string): ChatStreamEvent[] {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      return lines.flatMap(parseLine);
    },
    /** 스트림이 끝났을 때 남은 줄(개행 없이 끝난 마지막 줄)을 처리한다. */
    flush(): ChatStreamEvent[] {
      const rest = buffer;
      buffer = "";
      return parseLine(rest);
    },
  };
}

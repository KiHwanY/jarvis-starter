import type { ActionView } from "@jarvis/shared/actions";
import type { ToolStatus } from "./chat-types";

export interface ToolChipData {
  id: string;
  name: string;
  status: ToolStatus;
  /** 끝났을 때 서버가 준 요약. 예: "메모 저장 · 우유 사기" */
  summary?: string;
}

export interface ChatViewMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** assistant 답에 쓰인 툴 실행 표시(답 위에 칩으로). */
  tools?: ToolChipData[];
  /** 사용자 확인이 필요한 작업(답 아래에 카드로). */
  actions?: ActionView[];
}

type Messages = readonly ChatViewMessage[];

function updateById(
  messages: Messages,
  id: string,
  update: (message: ChatViewMessage) => ChatViewMessage,
): ChatViewMessage[] {
  return messages.map((m) => (m.id === id ? update(m) : m));
}

export function appendText(
  messages: Messages,
  id: string,
  text: string,
): ChatViewMessage[] {
  return updateById(messages, id, (m) => ({ ...m, content: m.content + text }));
}

/** 같은 id 의 칩은 상태만 바꾸고(running → ok 등), 처음 보는 id 면 추가한다. */
export function upsertTool(
  messages: Messages,
  id: string,
  tool: ToolChipData,
): ChatViewMessage[] {
  return updateById(messages, id, (m) => {
    const tools = m.tools ?? [];
    return {
      ...m,
      tools: tools.some((t) => t.id === tool.id)
        ? tools.map((t) => (t.id === tool.id ? tool : t))
        : [...tools, tool],
    };
  });
}

export function addAction(
  messages: Messages,
  id: string,
  action: ActionView,
): ChatViewMessage[] {
  return updateById(messages, id, (m) => ({
    ...m,
    actions: [...(m.actions ?? []), action],
  }));
}

/**
 * done 없이 끝난 턴을 정리한다.
 * - 카드가 오지 않았으면 "확인 요청" 칩을 "오류"로 바꾼다(없는 카드를 확인하라고 하지 않게).
 * - 글도 칩도 카드도 없는 빈 말풍선은 지운다. 있으면 무슨 일이 있었는지 보이도록 남긴다.
 */
export function settleFailedTurn(
  messages: Messages,
  id: string,
): ChatViewMessage[] {
  return updateById(messages, id, (m) => {
    if (m.tools === undefined || (m.actions?.length ?? 0) > 0) return m;
    return {
      ...m,
      tools: m.tools.map((t) =>
        t.status === "confirm_requested" ? { ...t, status: "error" } : t,
      ),
    };
  }).filter(
    (m) =>
      m.id !== id ||
      m.content !== "" ||
      (m.tools?.length ?? 0) > 0 ||
      (m.actions?.length ?? 0) > 0,
  );
}

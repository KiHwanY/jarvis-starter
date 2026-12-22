import { type ActionView, actionViewSchema } from "@jarvis/shared/actions";
import { z } from "zod";

export type ResolveOutcome =
  { kind: "action"; action: ActionView } | { kind: "error"; message: string };

export const UNKNOWN_RESULT_MESSAGE =
  "처리 결과를 확인하지 못했어요. 다시 눌러 주세요.";

const TIMEOUT_MS = 15_000;

/** 서버 응답(외부 입력). 409 에도 현재 상태가 action 으로 온다. */
const actionBodySchema = z.object({ action: actionViewSchema });
const errorBodySchema = z.object({ message: z.string() });

/** 카드의 버튼을 서버에 전한다. 다시 보내도 서버가 한 번만 실행하므로 실패하면 다시 눌러도 된다. */
export async function resolveAction(
  id: string,
  decision: "confirm" | "cancel",
): Promise<ResolveOutcome> {
  try {
    const res = await fetch(`/api/actions/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = await res.json();
    const resolved = actionBodySchema.safeParse(body);
    if (resolved.success) {
      return { kind: "action", action: resolved.data.action };
    }
    // 4xx 는 실행되지 않은 것이 확실하므로 서버 문구를, 나머지는 결과를 모른다고 알린다.
    const failed = errorBodySchema.safeParse(body);
    if (res.status >= 400 && res.status < 500 && failed.success) {
      return { kind: "error", message: failed.data.message };
    }
  } catch {
    // 네트워크 오류, 시간 초과, JSON 이 아닌 응답
  }
  return { kind: "error", message: UNKNOWN_RESULT_MESSAGE };
}

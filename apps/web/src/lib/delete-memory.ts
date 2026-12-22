import { z } from "zod";

export type DeleteMemoryOutcome =
  | { kind: "deleted"; hiddenTurns: number }
  | { kind: "gone" }
  | { kind: "error"; message: string };

export const DELETE_UNKNOWN_MESSAGE =
  "지웠는지 확인하지 못했어요. 다시 눌러 주세요.";

const TIMEOUT_MS = 15_000;
const deletedSchema = z.object({ hiddenTurns: z.int().min(0) });
const errorSchema = z.object({ error: z.string(), message: z.string() });

/** 기억 1건을 지운다. 다시 보내도 안전하다(이미 지워졌으면 gone). */
export async function requestMemoryDelete(
  id: string,
): Promise<DeleteMemoryOutcome> {
  try {
    const res = await fetch(`/api/memories/${id}`, {
      method: "DELETE",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = await res.json();
    const deleted = deletedSchema.safeParse(body);
    if (res.ok && deleted.success) {
      return { kind: "deleted", hiddenTurns: deleted.data.hiddenTurns };
    }
    const failed = errorSchema.safeParse(body);
    if (failed.success) {
      if (res.status === 404 && failed.data.error === "not_found") {
        return { kind: "gone" };
      }
      if (res.status >= 400 && res.status < 500) {
        return { kind: "error", message: failed.data.message };
      }
    }
  } catch {
    // 네트워크 오류, 시간 초과, JSON 이 아닌 응답
  }
  return { kind: "error", message: DELETE_UNKNOWN_MESSAGE };
}

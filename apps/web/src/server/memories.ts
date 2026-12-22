import "server-only";
import { z } from "zod";
import { isTrustedOrigin } from "./trusted-origin";

/** 기억 삭제 API 가 쓰는 외부 의존성. 테스트에서는 mock 으로 바꾼다. */
export interface MemoryDeps {
  userId: string;
  /** 배포 주소(APP_ORIGIN). 없으면 이 컴퓨터에서 연 화면만 허용한다. */
  appOrigin: string | undefined;
  /** 지웠으면 검색에서 뺀 지난 대화 수, 없거나 남의 것이면 null. */
  deleteMemory(
    userId: string,
    id: string,
  ): Promise<{ hiddenTurns: number } | null>;
  log(line: string): void;
}

const idSchema = z.uuid();
const NO_STORE = { "Cache-Control": "no-store" } as const;

const ERRORS = {
  invalid_request: [400, "요청을 처리할 수 없어요. 다시 시도해 주세요."],
  forbidden_origin: [403, "이 화면에서는 지울 수 없어요."],
  not_found: [404, "이미 지워졌어요."],
  internal: [500, "지우지 못했어요. 다시 눌러 주세요."],
} as const satisfies Record<string, readonly [number, string]>;

function errorResponse(code: keyof typeof ERRORS): Response {
  const [status, message] = ERRORS[code];
  return Response.json({ error: code, message }, { status, headers: NO_STORE });
}

/** DELETE /api/memories/[id]: 사용자가 기억 화면에서 직접 고르고 확인한 1건을 지운다. LLM 은 부를 수 없다. */
export async function runDeleteMemory(
  request: Request,
  rawId: string,
  deps: MemoryDeps,
): Promise<Response> {
  if (!isTrustedOrigin(request.headers, deps.appOrigin)) {
    return errorResponse("forbidden_origin");
  }
  const id = idSchema.safeParse(rawId);
  if (!id.success) return errorResponse("invalid_request");
  try {
    const deleted = await deps.deleteMemory(deps.userId, id.data);
    deps.log(`[memory] delete ${deleted === null ? "not_found" : "ok"}`);
    return deleted === null
      ? errorResponse("not_found")
      : Response.json(deleted, { headers: NO_STORE });
  } catch (error) {
    deps.log(
      `[memory] delete failed: ${error instanceof Error ? error.name : "unknown"}`,
    );
    return errorResponse("internal");
  }
}

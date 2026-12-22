import "server-only";
import type { ActionView } from "@jarvis/shared/actions";
import { z } from "zod";
import { isJsonRequest } from "./is-json";
import { readLimitedBody } from "./read-limited-body";
import { isTrustedOrigin } from "./trusted-origin";

/** 확인 API 가 쓰는 외부 의존성. 테스트에서는 mock 으로 바꾼다. */
export interface ActionDeps {
  userId: string;
  /** 배포 주소(APP_ORIGIN). 없으면 이 컴퓨터에서 연 화면만 허용한다. */
  appOrigin: string | undefined;
  resolvePendingAction(
    userId: string,
    id: string,
    decision: "confirm" | "cancel",
  ): Promise<
    | {
        kind: "resolved" | "not_pending" | "target_changed";
        action: ActionView;
      }
    | { kind: "not_found" }
  >;
  log(line: string): void;
}

const idSchema = z.uuid();
const bodySchema = z
  .object({ decision: z.enum(["confirm", "cancel"]) })
  .strict();
const MAX_BODY_BYTES = 1024;
const BODY_TIMEOUT_MS = 5_000;
const NO_STORE = { "Cache-Control": "no-store" } as const;

const ERRORS = {
  invalid_request: [400, "요청을 처리할 수 없어요. 다시 시도해 주세요."],
  forbidden_origin: [403, "이 화면에서는 실행할 수 없어요."],
  not_found: [404, "확인할 작업을 찾지 못했어요."],
  not_pending: [409, "이미 처리됐거나 시간이 지난 작업이에요."],
  target_changed: [409, "내용이 바뀌었거나 이미 없어서 실행하지 않았어요."],
  unsupported_media: [415, "요청을 처리할 수 없어요. 다시 시도해 주세요."],
  internal: [500, "처리하지 못했어요. 다시 눌러 주세요."],
} as const satisfies Record<string, readonly [number, string]>;

function errorResponse(
  code: keyof typeof ERRORS,
  action?: ActionView,
): Response {
  const [status, message] = ERRORS[code];
  return Response.json(
    { error: code, message, ...(action === undefined ? {} : { action }) },
    { status, headers: NO_STORE },
  );
}

async function readDecision(
  request: Request,
): Promise<"confirm" | "cancel" | null> {
  try {
    const body = await readLimitedBody(
      request,
      MAX_BODY_BYTES,
      AbortSignal.any([request.signal, AbortSignal.timeout(BODY_TIMEOUT_MS)]),
    );
    if (!body.ok) return null;
    const parsed = bodySchema.safeParse(
      JSON.parse(new TextDecoder().decode(body.bytes)),
    );
    return parsed.success ? parsed.data.decision : null;
  } catch {
    return null; // JSON 이 아니거나 끝까지 오지 않은 본문
  }
}

/** POST /api/actions/[id]: 사용자가 화면에서 누른 확인·취소. 위험한 작업이 실행되는 유일한 경로다. */
export async function runAction(
  request: Request,
  rawId: string,
  deps: ActionDeps,
): Promise<Response> {
  if (!isJsonRequest(request)) return errorResponse("unsupported_media");
  if (!isTrustedOrigin(request.headers, deps.appOrigin)) {
    return errorResponse("forbidden_origin");
  }
  const id = idSchema.safeParse(rawId);
  const decision = await readDecision(request);
  if (!id.success || decision === null) return errorResponse("invalid_request");

  try {
    const result = await deps.resolvePendingAction(
      deps.userId,
      id.data,
      decision,
    );
    deps.log(`[action] ${decision} ${result.kind}`);
    if (result.kind === "not_found") return errorResponse("not_found");
    if (result.kind === "resolved") {
      return Response.json({ action: result.action }, { headers: NO_STORE });
    }
    return errorResponse(result.kind, result.action);
  } catch (error) {
    // 롤백됐으므로 다시 누를 수 있다. 원문에는 메모 내용이 섞일 수 있어 이름만 남긴다.
    deps.log(
      `[action] ${decision} failed: ${error instanceof Error ? error.name : "unknown"}`,
    );
    return errorResponse("internal");
  }
}

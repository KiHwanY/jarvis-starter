import type { ToolCall } from "@jarvis/llm";
import type {
  ToolContext,
  ToolErrorCode,
  ToolPrepareOutcome,
  ToolRegistry,
  ToolRunOutcome,
  ToolRunResult,
} from "./types";

const ERROR_SUMMARY: Record<ToolErrorCode, string> = {
  unknown_tool: "알 수 없는 도구",
  invalid_input: "입력 오류",
  timeout: "시간 초과",
  aborted: "중단됨",
  tool_failed: "실행 실패",
  too_many_calls: "호출 수 초과로 건너뜀",
  confirmation_required: "확인이 필요해 실행하지 않음",
  target_not_found: "대상을 찾지 못함",
};

const CONFIRMATION_MESSAGE =
  "이 작업은 화면 확인 절차에 연결되어 있지 않아 실행할 수 없다.";

/** 확인 카드를 띄운 뒤 LLM 에 주는 고정 문구. */
const AWAITING_CONFIRMATION = JSON.stringify({
  status: "awaiting_user_confirmation",
  message:
    "아직 실행되지 않았다. 사용자가 화면의 확인 버튼을 눌러야 실행된다. 실행했다고 말하지 말고 화면에서 확인해 달라고 짧게 안내한다.",
});

/**
 * 오류 결과. LLM 에는 코드(와 입력 오류 경로)만 준다. 에러 원문·스택은 넣지 않는다.
 * 에이전트 루프가 too_many_calls 처럼 실행 없이 돌려줄 때도 쓴다.
 */
export function toolErrorResult(
  code: ToolErrorCode,
  options: { paths?: readonly string[]; durationMs?: number } = {},
): ToolRunResult {
  const blocked = code === "confirmation_required";
  const body: Record<string, unknown> = { error: code };
  if (options.paths !== undefined) body.issues = options.paths;
  if (blocked) body.message = CONFIRMATION_MESSAGE;
  return {
    status: blocked ? "blocked" : "error",
    errorCode: code,
    modelContent: JSON.stringify(body),
    summary: ERROR_SUMMARY[code],
    durationMs: options.durationMs ?? 0,
  };
}

/**
 * 순서: 이름 조회(unknown_tool) → requiresConfirmation 이면 실행(run)하지 않고 prepare 로 확인 카드 초안만
 * 만들며, prepare 가 없으면 blocked → Zod 검증(invalid_input) → timeoutMs 와 턴 signal 을 합쳐 실행 → 예외는 tool_failed. 결과는 항상 resolve 한다(throw 없음).
 */
export async function runTool(
  registry: ToolRegistry,
  call: ToolCall,
  ctx: ToolContext,
): Promise<ToolRunResult> {
  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  const tool = registry.get(call.name);
  if (tool === undefined) return toolErrorResult("unknown_tool");
  if (tool.requiresConfirmation && tool.prepare === undefined) {
    return toolErrorResult("confirmation_required");
  }
  if (ctx.signal.aborted) return toolErrorResult("aborted");

  const timeout = new AbortController();
  const signal = AbortSignal.any([ctx.signal, timeout.signal]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  // execute 가 signal 을 무시하고 멈춰 있어도 기다림을 끊는다.
  const stopped = new Promise<"timeout" | "aborted">((resolve) => {
    timer = setTimeout(() => {
      timeout.abort();
      resolve("timeout");
    }, tool.timeoutMs);
    onAbort = () => resolve(ctx.signal.aborted ? "aborted" : "timeout");
    signal.addEventListener("abort", onAbort, { once: true });
  });
  const running: Promise<ToolRunOutcome | ToolPrepareOutcome> =
    tool.requiresConfirmation && tool.prepare !== undefined
      ? tool.prepare(call.input, { ...ctx, signal })
      : tool.run(call.input, { ...ctx, signal });
  running.catch(() => {}); // 먼저 끝난 쪽이 stopped 일 때의 unhandled rejection 방지

  try {
    const outcome = await Promise.race([running, stopped]);
    if (outcome === "timeout" || outcome === "aborted") {
      return toolErrorResult(outcome, { durationMs: elapsed() });
    }
    if (outcome.kind === "blocked") {
      return toolErrorResult("confirmation_required", {
        durationMs: elapsed(),
      });
    }
    if (outcome.kind === "invalid_input") {
      return toolErrorResult("invalid_input", {
        paths: outcome.paths,
        durationMs: elapsed(),
      });
    }
    if (outcome.kind === "not_found") {
      return toolErrorResult("target_not_found", { durationMs: elapsed() });
    }
    if (outcome.kind === "ready") {
      return {
        status: "confirm_requested",
        modelContent: AWAITING_CONFIRMATION,
        summary: outcome.summary,
        durationMs: elapsed(),
        draft: outcome.draft,
      };
    }
    return {
      status: "ok",
      modelContent: outcome.modelContent,
      summary: outcome.summary,
      durationMs: elapsed(),
    };
  } catch {
    const code: ToolErrorCode = ctx.signal.aborted
      ? "aborted"
      : timeout.signal.aborted
        ? "timeout"
        : "tool_failed";
    return toolErrorResult(code, { durationMs: elapsed() });
  } finally {
    clearTimeout(timer);
    if (onAbort !== undefined) signal.removeEventListener("abort", onAbort);
  }
}

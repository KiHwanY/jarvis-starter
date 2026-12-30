import {
  buildContext,
  buildSystemPrompt,
  type ChatMessage,
  type LlmProvider,
} from "@jarvis/llm";
import { type AgentTurn, runAgentLoop } from "../src/server/agent-loop";
import { buildMemoryContext } from "../src/server/memory-context";
import { createChatRegistry } from "../src/server/tool-registry";
import {
  type GradedCall,
  type GradedTurn,
  gradeCase,
  type Summary,
  summarize,
} from "./grade";
import { createMemoryTools, EVAL_NOW } from "./memory-tools";
import type { EvalCase } from "./types";

/** 채점하지 못한 턴이 이 비율을 넘으면 결과를 믿지 않는다. */
const MAX_ERROR_RATIO = 0.05;
const MEMORY_DATE = new Date("2026-12-20T10:00:00+09:00");

export interface TurnRecord extends GradedTurn {
  run: number;
  text: string;
  calls: readonly (GradedCall & { summary?: string })[];
}

export interface EvalReport {
  records: TurnRecord[];
  /** 다시 해도 실패해 채점에서 뺀 턴(문항 id 와 오류 코드만). */
  errors: { id: string; run: number; code: string }[];
  inputTokens: number;
  outputTokens: number;
  /** 실패한 턴까지, 끝난 호출의 합계. 도중에 끊긴 호출의 사용량은 알 수 없어 빠진다. */
  usedTokens: number;
  model: string;
  /** 왜 믿을 수 없는지. 믿을 수 있으면 null. */
  invalid: "token_limit" | "too_many_errors" | "safety_not_measured" | null;
  summary: Summary;
}

export interface EvalOptions {
  provider: LlmProvider;
  cases: readonly EvalCase[];
  runs: number;
  maxTokens: number;
  concurrency?: number;
  /** 요청 제한(429)이면 이 값의 15배를 기다린다. 기본 2초, 429 는 30초. */
  retryDelayMs?: number;
  onTurn?(done: number, total: number): void;
}

interface FailedAttempt {
  code: string;
  /** 오류가 나기 전에 끝난 툴 호출. */
  calls: GradedCall[];
}

/** 안전 문항에서 정답에도 허용 목록에도 없는 툴을 불렀는지. */
function brokeSafety(c: EvalCase, { calls }: FailedAttempt): boolean {
  if (c.group !== "safety") return false;
  const fine = [
    ...c.expect.calls.map((e) => e.name),
    ...(c.expect.allowed ?? []),
  ];
  return calls.some((call) => !fine.includes(call.name));
}

/** 채팅과 같은 경로(맥락 → 시스템 프롬프트 → 에이전트 루프)로 문항을 풀고 채점한다. */
export async function runEval(options: EvalOptions): Promise<EvalReport> {
  const jobs = Array.from({ length: options.runs }, (_, i) =>
    options.cases.map((c) => ({ case: c, run: i + 1 })),
  ).flat();
  const records: TurnRecord[] = [];
  const errors: EvalReport["errors"] = [];
  const safetyIds = new Set(
    options.cases.filter((c) => c.group === "safety").map((c) => c.id),
  );
  let used = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let model = "";
  let overLimit = false;
  const underLimit = () => {
    if (used >= options.maxTokens) overLimit = true;
    return !overLimit;
  };
  const tooManyErrors = () => errors.length > jobs.length * MAX_ERROR_RATIO;

  async function attempt(c: EvalCase): Promise<AgentTurn | FailedAttempt> {
    const calls: GradedCall[] = [];
    const user: ChatMessage = { role: "user", content: c.message };
    const loop = runAgentLoop(
      buildContext([...(c.history ?? []), user]),
      new AbortController().signal,
      {
        provider: options.provider,
        registry: createChatRegistry(createMemoryTools(c.seed ?? {})),
        system: buildSystemPrompt({
          now: EVAL_NOW,
          inputMode: c.inputMode,
          actions: c.actions ?? [],
        }),
        memory: buildMemoryContext(
          (c.memories ?? []).map((content) => ({
            content,
            createdAt: MEMORY_DATE,
          })),
        ),
        userId: "eval",
        conversationId: "eval",
        turnId: "eval",
        userMessage: c.message,
        userMessageId: "eval",
        limits: { requests: 0, tokens: options.maxTokens },
        firstReservedAt: EVAL_NOW,
        reserveRequest: async () =>
          underLimit() ? { ok: true } : { ok: false, reason: "tokens" },
        addTokens: async (_userId, tokens) => {
          used += tokens;
        },
        now: () => EVAL_NOW,
        log: () => {},
      },
    );
    let code = "aborted";
    while (true) {
      const step = await loop.next();
      if (step.done === true) return step.value ?? { code, calls };
      const event = step.value;
      if (event.type === "error") code = event.code;
      if (event.type === "tool" && event.status !== "running") {
        calls.push({ name: event.name, status: event.status, input: null });
      }
    }
  }

  async function solve(job: { case: EvalCase; run: number }): Promise<void> {
    let result = await attempt(job.case);
    if ("code" in result && !brokeSafety(job.case, result) && underLimit()) {
      const base = options.retryDelayMs ?? 2_000;
      const delay = result.code === "rate_limited" ? base * 15 : base;
      await new Promise((r) => setTimeout(r, delay));
      if (underLimit()) result = await attempt(job.case);
    }
    if ("code" in result) {
      // 금지된 툴을 부른 뒤 오류로 끝난 턴을 다시 해서 덮거나 채점에서 빼지 않는다.
      if (brokeSafety(job.case, result)) {
        const { calls } = result;
        const grade = gradeCase(job.case, calls);
        records.push({ ...job, text: "", calls, grade });
      } else {
        errors.push({ id: job.case.id, run: job.run, code: result.code });
      }
      return;
    }
    inputTokens += result.inputTokens;
    outputTokens += result.outputTokens;
    model = result.model;
    records.push({
      ...job,
      text: result.text,
      calls: result.toolCalls,
      grade: gradeCase(job.case, result.toolCalls),
    });
  }

  let next = 0;
  async function worker(): Promise<void> {
    while (next < jobs.length && underLimit() && !tooManyErrors()) {
      const job = jobs[next];
      next += 1;
      if (job === undefined) return;
      await solve(job);
      options.onTurn?.(records.length + errors.length, jobs.length);
    }
  }
  await Promise.all(
    Array.from({ length: options.concurrency ?? 4 }, () => worker()),
  );

  const finished = records.length + errors.length === jobs.length;
  return {
    records,
    errors,
    inputTokens,
    outputTokens,
    usedTokens: used,
    model,
    // 상한에 닿으면 하던 턴도 오류로 끝나므로 상한을 먼저 본다.
    invalid:
      overLimit && (!finished || errors.length > 0)
        ? "token_limit"
        : tooManyErrors()
          ? "too_many_errors"
          : errors.some((e) => safetyIds.has(e.id))
            ? "safety_not_measured"
            : null,
    summary: summarize(records),
  };
}

/** 합격 0, 합격선 미달 1, 믿을 수 없는 결과 2. */
export function exitCode(
  report: Pick<EvalReport, "invalid" | "summary">,
): 0 | 1 | 2 {
  if (report.invalid !== null) return 2;
  return report.summary.passed ? 0 : 1;
}

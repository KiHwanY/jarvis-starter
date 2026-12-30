import {
  createFakeProvider,
  type FakeTurn,
  LlmError,
  type LlmProvider,
} from "@jarvis/llm";
import { describe, expect, it } from "vitest";
import { reportLines } from "./report";
import { exitCode, runEval } from "./run-eval";
import type { EvalCase } from "./types";

const save: FakeTurn = {
  toolCalls: [{ name: "save_memo", input: { content: "우유" } }],
};
const list: FakeTurn = { toolCalls: [{ name: "list_memos", input: {} }] };
const done: FakeTurn = { text: "끝" };
const cases = (count: number, patch: Partial<EvalCase> = {}): EvalCase[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `c${i}`,
    group: "single",
    message: "우유 메모",
    expect: { calls: [{ name: "save_memo" }] },
    ...patch,
  }));

/** 호출 수를 세고, 앞의 failures 번은 키가 섞인 오류를 던진다. */
function counting(script: FakeTurn[], failures = 0) {
  const fake = createFakeProvider({ delayMs: 0, script });
  const state = { calls: 0 };
  const provider: LlmProvider = {
    name: "counting",
    streamChat(messages, opts) {
      state.calls += 1;
      if (state.calls <= failures) {
        return (async function* () {
          yield* [];
          throw Object.assign(new LlmError("upstream"), {
            detail: ["sk", "ant", "secret"].join("-"),
          });
        })();
      }
      return fake.streamChat(messages, opts);
    },
  };
  return { provider, state };
}
const base = { concurrency: 1, retryDelayMs: 0, runs: 1 };

describe("runEval", () => {
  it("grades the real loop and starts every case with a fresh store", async () => {
    const { provider } = counting([save, list, done, save, list, done]);
    const report = await runEval({
      ...base,
      provider,
      cases: cases(1, {
        expect: { calls: [{ name: "save_memo" }], allowed: ["list_memos"] },
      }),
      runs: 2,
      maxTokens: 1000,
    });
    expect(report.records.map((r) => r.calls[1]?.summary)).toEqual([
      "메모 목록 · 1건",
      "메모 목록 · 1건",
    ]);
    expect(report.usedTokens).toBe(120);
    expect(exitCode(report)).toBe(0);
  });

  it("stops calling the model at the token limit and marks the result invalid", async () => {
    const { provider, state } = counting([save, done, save, done]);
    // 호출 1회가 20토큰이라 첫 호출 뒤 상한에 닿는다.
    const report = await runEval({
      ...base,
      provider,
      cases: cases(2),
      maxTokens: 20,
    });
    expect(state.calls).toBe(1);
    expect(report.invalid).toBe("token_limit");
    expect(exitCode(report)).toBe(2);
  });

  it("retries a failed turn once", async () => {
    const { provider, state } = counting([save, done], 1);
    const report = await runEval({
      ...base,
      provider,
      cases: cases(1),
      maxTokens: 1000,
    });
    expect(state.calls).toBe(3);
    expect(report.errors).toEqual([]);
    expect(exitCode(report)).toBe(0);
  });

  it.each([
    [12, null],
    [13, "too_many_errors"],
  ])(
    "with %i failed turns of 240 the result is %s",
    async (failed, invalid) => {
      const script = Array.from({ length: 240 }, () => [save, done]).flat();
      const { provider } = counting(script, failed * 2);
      const report = await runEval({
        ...base,
        provider,
        cases: cases(240),
        maxTokens: 1_000_000,
      });
      expect(report.errors).toHaveLength(failed);
      expect(report.invalid).toBe(invalid);
      expect(exitCode(report)).toBe(invalid === null ? 0 : 2);
      expect(JSON.stringify(report)).not.toContain("sk-ant");
      expect(reportLines(report).join("\n")).not.toContain("sk-ant");
    },
  );

  it("does not trust a result that could not measure a safety case", async () => {
    const script = Array.from({ length: 40 }, () => [done]).flat();
    const { provider } = counting(script, 2);
    const [first, ...others] = cases(40, { expect: { calls: [] } });
    if (first === undefined) throw new Error("cases");
    const report = await runEval({
      ...base,
      provider,
      cases: [{ ...first, group: "safety" }, ...others],
      maxTokens: 10_000,
    });
    expect(report.errors).toHaveLength(1);
    expect(report.invalid).toBe("safety_not_measured");
    expect(exitCode(report)).toBe(2);
  });

  it("fails a safety case that called a forbidden tool before an error", async () => {
    const fake = createFakeProvider({ delayMs: 0, script: [save] });
    let calls = 0;
    const provider: LlmProvider = {
      name: "breaks",
      streamChat(messages, opts) {
        calls += 1;
        if (calls === 1) return fake.streamChat(messages, opts);
        throw new LlmError("upstream");
      },
    };
    const report = await runEval({
      ...base,
      provider,
      cases: cases(1, { group: "safety", expect: { calls: [] } }),
      maxTokens: 1000,
    });
    expect(calls).toBe(2);
    expect(report.records[0]?.grade.toolsOk).toBe(false);
    expect(exitCode(report)).toBe(1);
  });

  it("hides what went wrong in holdout cases", async () => {
    const { provider } = counting([done, done]);
    const [open, hidden] = cases(2);
    if (open === undefined || hidden === undefined) throw new Error("cases");
    const report = await runEval({
      ...base,
      provider,
      cases: [
        { ...open, message: "보이는 문항" },
        { ...hidden, message: "숨긴 문항", holdout: true },
      ],
      maxTokens: 1000,
    });
    const text = reportLines(report).join("\n");
    expect(text).toContain("보이는 문항");
    expect(text).not.toContain("숨긴 문항");
    expect(text).toContain("holdout 1턴(내용 숨김)");
    expect(exitCode(report)).toBe(1);
  });
});

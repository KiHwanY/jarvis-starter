import type { Ratio } from "./grade";
import type { EvalReport } from "./run-eval";
import { type EvalCase, GROUPS } from "./types";

/** claude-haiku-5-5, 프롬프트 10만 토큰 이하(100만 토큰당 달러). stage-5.md [A2]. */
const PRICE = { model: "claude-haiku-5-5", input: 0.1, output: 0.5 };

const show = ({ ok, total }: Ratio) =>
  total === 0 ? "-" : `${((ok / total) * 100).toFixed(1)}% (${ok}/${total})`;

export function countLines(cases: readonly EvalCase[]): string[] {
  const count = (group: string) =>
    cases.filter((c) => c.group === group).length;
  return [
    `cases ${cases.length}`,
    GROUPS.map((g) => `${g} ${count(g)}`).join(", "),
    `holdout ${cases.filter((c) => c.holdout === true).length}`,
  ];
}

/** 화면에 낼 결과. holdout 문항은 틀린 내용 없이 수만 알린다. */
export function reportLines(report: EvalReport): string[] {
  const { summary: s } = report;
  const failed = report.records.filter(
    (r) => !r.grade.toolsOk || r.grade.inputOk === false,
  );
  const cost =
    (report.inputTokens * PRICE.input + report.outputTokens * PRICE.output) /
    1_000_000;
  return [
    `분야 정확도 ${show(s.domain)}`,
    `툴 선택 정확도 ${show(s.tools)}`,
    `입력 정확도 ${show(s.input)}`,
    ...GROUPS.flatMap((g) => {
      const value = s.groups[g];
      return value === undefined ? [] : [`  ${g} ${show(value)}`];
    }),
    `holdout ${show(s.holdout)}`,
    `틀린 턴 중 다른 분야 ${show(s.crossDomain)}`,
    `유효 ${report.records.length}턴, 오류 ${report.errors.length}턴`,
    ...report.errors.map((e) => `  오류 ${e.id} #${e.run} ${e.code}`),
    `토큰 입력 ${report.inputTokens}, 출력 ${report.outputTokens}(실패한 턴까지 합계 ${report.usedTokens}), 모델 ${report.model}`,
    ...(report.model.startsWith(PRICE.model)
      ? [`비용(성공한 턴만 계산) $${cost.toFixed(3)}`]
      : []),
    ...failed
      .filter((r) => r.case.holdout !== true)
      .map(
        (r) =>
          `  틀림 ${r.case.id} #${r.run}: ${r.case.message} → ${r.calls.map((c) => `${c.name}(${JSON.stringify(c.input)}) ${c.status}`).join(", ") || "호출 없음"}`,
      ),
    `  틀림 holdout ${failed.filter((r) => r.case.holdout === true).length}턴(내용 숨김)`,
    report.invalid === null
      ? s.passed
        ? "결과: 합격"
        : "결과: 합격선 미달"
      : `결과: 무효 (${report.invalid})`,
  ];
}

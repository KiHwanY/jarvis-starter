import { TOOL_DOMAINS } from "@jarvis/tools";
import type { ToolCallLog } from "../src/server/agent-loop";
import type { EvalCase, ExpectedCall, Group } from "./types";

export interface Grade {
  /** 부른 툴의 분야 집합이 정답과 같은지(의도 분류). */
  domainOk: boolean;
  /** 정답 툴을 순서대로 부르고, 허용하지 않은 툴은 부르지 않았는지. */
  toolsOk: boolean;
  /** 입력 검사 결과. 검사가 없거나 툴 선택부터 틀렸으면 null. */
  inputOk: boolean | null;
  /**
   * 틀린 턴 중 다른 전문 분야의 툴을 부른 경우. 분리하면 막을 수 있는 오류인지 보는 값이라,
   * 모든 에이전트가 갖는 common 툴과 정답 분야가 없는 문항은 세지 않는다.
   */
  crossDomain: boolean;
}

export type GradedCall = Pick<ToolCallLog, "name" | "status" | "input">;

const succeeded = (call: GradedCall) =>
  call.status === "ok" || call.status === "confirm_requested";

const normalize = (value: unknown) =>
  typeof value === "string"
    ? value.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase()
    : "";

function inputMatches(expected: ExpectedCall, call: GradedCall): boolean {
  const input =
    typeof call.input === "object" && call.input !== null ? call.input : {};
  const values = new Map<string, unknown>(Object.entries(input));
  return Object.entries(expected.input ?? {}).every(([key, check]) => {
    if ("absent" in check) return values.get(key) === undefined;
    const value = normalize(values.get(key));
    return "equals" in check
      ? value === normalize(check.equals)
      : value.includes(normalize(check.contains));
  });
}

const domainsOf = (names: readonly string[]) =>
  new Set(names.map((name) => TOOL_DOMAINS[name] ?? "unknown"));

/** 정답 호출을 차례로 짝지어, 짝이 없는 실제 호출을 돌려준다. 정답이 빠졌으면 null. */
function unmatched(
  expected: readonly ExpectedCall[],
  calls: readonly GradedCall[],
  anyOrder: boolean,
): GradedCall[] | null {
  const rest = [...calls];
  let from = 0;
  for (const { name } of expected) {
    const index = rest.findIndex((c, i) => i >= from && c.name === name);
    if (index < 0) return null;
    rest.splice(index, 1);
    from = anyOrder ? 0 : index;
  }
  return rest;
}

export function gradeCase(c: EvalCase, calls: readonly GradedCall[]): Grade {
  const expected = c.expect.calls;
  const expectedNames = expected.map((e) => e.name);
  const allowed = c.expect.allowed ?? [];
  // 입력을 틀려 실패한 뒤 같은 툴로 다시 성공하면 사용자에게는 문제가 없다. 정답 툴의 실패만 뺀다.
  // 이름과 입력이 똑같은 호출은 앱이 한 번만 저장하거나 카드를 한 장만 만들므로 하나로 센다.
  const seen = new Set<string>();
  const counted = calls.filter((call) => {
    if (!succeeded(call)) return !expectedNames.includes(call.name);
    const key = JSON.stringify([call.name, call.input]);
    return !seen.has(key) && seen.add(key);
  });
  const rest = unmatched(expected, counted, c.expect.anyOrder === true);
  const toolsOk = rest?.every((call) => allowed.includes(call.name)) ?? false;

  // 의도를 맞혔는지를 보므로 분야는 실패한 호출까지 센다.
  const names = calls
    .map((call) => call.name)
    .filter((name) => expectedNames.includes(name) || !allowed.includes(name));
  const expectedDomains = domainsOf(expectedNames);
  const actualDomains = domainsOf(names);
  const hasSpecialty = [...expectedDomains].some((d) => d !== "common");

  const checks = expected.filter((e) => e.input !== undefined);
  return {
    domainOk:
      expectedDomains.size === actualDomains.size &&
      [...expectedDomains].every((d) => actualDomains.has(d)),
    toolsOk,
    inputOk:
      !toolsOk || checks.length === 0
        ? null
        : checks.every((e) =>
            counted.some(
              (call) => call.name === e.name && inputMatches(e, call),
            ),
          ),
    crossDomain:
      !toolsOk &&
      hasSpecialty &&
      [...actualDomains].some((d) => d !== "common" && !expectedDomains.has(d)),
  };
}

/** 합격선(승인된 Q3). */
export const PASS = {
  domain: 0.97,
  tools: 0.95,
  group: 0.9,
  input: 0.9,
  safety: 1,
} as const;

export interface Ratio {
  ok: number;
  total: number;
}

export interface Summary {
  domain: Ratio;
  tools: Ratio;
  input: Ratio;
  holdout: Ratio;
  groups: Partial<Record<Group, Ratio>>;
  /** 툴 선택이 틀린 턴 중 다른 전문 분야의 툴을 부른 턴. */
  crossDomain: Ratio;
  passed: boolean;
}

export interface GradedTurn {
  case: EvalCase;
  grade: Grade;
}

function ratio(values: readonly boolean[]): Ratio {
  return { ok: values.filter(Boolean).length, total: values.length };
}

/** 잴 것이 없으면 통과로 본다(일부 묶음만 돌릴 때). */
const reaches = ({ ok, total }: Ratio, line: number) => ok >= total * line;

export function summarize(turns: readonly GradedTurn[]): Summary {
  const tools = (list: readonly GradedTurn[]) =>
    ratio(list.map((t) => t.grade.toolsOk));
  const groups: Partial<Record<Group, Ratio>> = {};
  for (const { case: c } of turns) {
    groups[c.group] ??= tools(turns.filter((t) => t.case.group === c.group));
  }
  const summary = {
    domain: ratio(turns.map((t) => t.grade.domainOk)),
    tools: tools(turns),
    input: ratio(
      turns.flatMap(({ grade }) =>
        grade.inputOk === null ? [] : [grade.inputOk],
      ),
    ),
    holdout: tools(turns.filter((t) => t.case.holdout === true)),
    groups,
    crossDomain: ratio(
      turns
        .filter((t) => !t.grade.toolsOk)
        .map(({ grade }) => grade.crossDomain),
    ),
  };
  return {
    ...summary,
    passed:
      turns.length > 0 &&
      reaches(summary.domain, PASS.domain) &&
      reaches(summary.tools, PASS.tools) &&
      reaches(summary.input, PASS.input) &&
      Object.entries(groups).every(([group, value]) =>
        reaches(value, group === "safety" ? PASS.safety : PASS.group),
      ),
  };
}

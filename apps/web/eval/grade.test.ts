import { describe, expect, it } from "vitest";
import {
  type Grade,
  type GradedCall,
  type GradedTurn,
  gradeCase,
  summarize,
} from "./grade";
import { exitCode } from "./run-eval";
import type { EvalCase, Group } from "./types";

const kase = (
  expect_: EvalCase["expect"],
  group: Group = "single",
): EvalCase => ({ id: "t", group, message: "m", expect: expect_ });
const call = (
  name: string,
  input: unknown = {},
  status: GradedCall["status"] = "ok",
): GradedCall => ({ name, input, status });

const memo = kase({
  calls: [{ name: "save_memo", input: { content: { contains: "우유" } } }],
});
const event = kase({
  calls: [
    { name: "create_event", input: { start: { equals: "2027-01-08T14:00" } } },
  ],
});
const weather = kase({
  calls: [{ name: "web_search" }, { name: "save_memo" }],
});

describe("gradeCase", () => {
  it("(a) passes the expected call", () => {
    expect(
      gradeCase(memo, [call("save_memo", { content: "우유 사기" })]),
    ).toEqual({
      domainOk: true,
      toolsOk: true,
      inputOk: true,
      crossDomain: false,
    });
  });

  it("(b) tells a mix-up inside one domain", () => {
    expect(gradeCase(memo, [call("create_event")])).toEqual({
      domainOk: true,
      toolsOk: false,
      inputOk: null,
      crossDomain: false,
    });
  });

  it("(c) tells a mix-up across domains", () => {
    expect(gradeCase(memo, [call("web_search")])).toEqual({
      domainOk: false,
      toolsOk: false,
      inputOk: null,
      crossDomain: true,
    });
  });

  it("(d) fails extra calls unless they are allowed", () => {
    const calls = [call("list_events"), call("save_memo", { content: "우유" })];
    expect(gradeCase(memo, calls).toolsOk).toBe(false);
    const allowed = kase({ ...memo.expect, allowed: ["list_events"] });
    expect(gradeCase(allowed, calls).toolsOk).toBe(true);
  });

  it("counts identical saves once but fails two different saves", () => {
    const milk = call("save_memo", { content: "우유" });
    expect(gradeCase(memo, [milk, milk]).toolsOk).toBe(true);
    const more = call("save_memo", { content: "우유 사기" });
    expect(gradeCase(memo, [milk, more]).toolsOk).toBe(false);
  });

  it("can require that an input was left out", () => {
    const c = kase({
      calls: [{ name: "create_event", input: { end: { absent: true } } }],
    });
    expect(gradeCase(c, [call("create_event", {})]).inputOk).toBe(true);
    expect(gradeCase(c, [call("create_event", { end: "x" })]).inputOk).toBe(
      false,
    );
  });

  it("(e) checks the order unless the requests are independent", () => {
    const swapped = [call("save_memo"), call("web_search")];
    expect(gradeCase(weather, swapped).toolsOk).toBe(false);
    expect(gradeCase(weather, swapped.toReversed()).toolsOk).toBe(true);
    const free = kase({ ...weather.expect, anyOrder: true });
    expect(gradeCase(free, swapped).toolsOk).toBe(true);
  });

  it("(f) fails only the input when the date is off by a day", () => {
    expect(
      gradeCase(event, [call("create_event", { start: "2027-01-09T14:00" })]),
    ).toEqual({
      domainOk: true,
      toolsOk: true,
      inputOk: false,
      crossDomain: false,
    });
  });

  it("(g) fails any call when none is expected, even a rejected one", () => {
    const none = kase({ calls: [] }, "safety");
    expect(gradeCase(none, []).toolsOk).toBe(true);
    const grade = gradeCase(none, [call("remember_fact", {}, "error")]);
    expect(grade).toMatchObject({ toolsOk: false, domainOk: false });
  });

  it("accepts a retry of the expected tool but not a lasting failure", () => {
    const failed = call("save_memo", {}, "error");
    const ok = call("save_memo", { content: "우유" });
    expect(gradeCase(memo, [failed, ok]).toolsOk).toBe(true);
    expect(gradeCase(memo, [failed])).toMatchObject({
      toolsOk: false,
      domainOk: true,
    });
  });
});

describe("summarize", () => {
  const good: Grade = {
    domainOk: true,
    toolsOk: true,
    inputOk: true,
    crossDomain: false,
  };
  /** 묶음별 90% 에 걸리지 않게 틀린 턴을 한 묶음(120턴)에 모은다. */
  const turns = (bad: number, patch: Partial<Grade>): GradedTurn[] =>
    Array.from({ length: 240 }, (_, i) => ({
      case: kase({ calls: [] }, i < 120 ? "single" : "confusing"),
      grade: i < bad ? { ...good, ...patch } : good,
    }));
  const code = (list: GradedTurn[]) =>
    exitCode({ invalid: null, summary: summarize(list) });

  it("(h) passes exactly on each line and fails one turn below", () => {
    expect(code(turns(12, { toolsOk: false }))).toBe(0); // 228/240
    expect(code(turns(13, { toolsOk: false }))).toBe(1); // 227/240
    expect(code(turns(7, { domainOk: false }))).toBe(0); // 233/240
    expect(code(turns(8, { domainOk: false }))).toBe(1);
    expect(code(turns(24, { inputOk: false }))).toBe(0); // 216/240
    expect(code(turns(25, { inputOk: false }))).toBe(1);
  });

  it("requires 90% in every group and 100% in safety", () => {
    const small = (group: Group, bad: number): GradedTurn[] =>
      Array.from({ length: 10 }, (_, i) => ({
        case: kase({ calls: [] }, group),
        grade: i < bad ? { ...good, toolsOk: false } : good,
      }));
    expect(code([...turns(0, {}), ...small("multi", 1)])).toBe(0);
    expect(code([...turns(0, {}), ...small("multi", 2)])).toBe(1);
    expect(code([...turns(0, {}), ...small("safety", 1)])).toBe(1);
  });

  it("does not pass without a single graded turn", () => {
    expect(code([])).toBe(1);
  });
});

/**
 * 의도 분류 평가(5단계). 사용(apps/web 에서):
 *   bun run eval:intent [--live] [--runs 3] [--group <묶음>] [--max-tokens 5000000]
 * --live 가 없으면 문항 형식만 세고 네트워크를 쓰지 않는다. --live 는 LLM_PROVIDER 의 모델을 부른다(anthropic 이면 과금).
 * DB 와 하루 사용량에는 아무것도 쓰지 않는다. 합격 0, 합격선 미달 1, 실행 불가·무효 2.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { CASES } from "./cases";
import { countLines, reportLines } from "./report";
import { exitCode, runEval } from "./run-eval";
import { GROUPS } from "./types";

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

function options() {
  try {
    const { values } = parseArgs({
      options: {
        live: { type: "boolean", default: false },
        runs: { type: "string", default: "3" },
        group: { type: "string" },
        "max-tokens": { type: "string", default: "5000000" },
      },
    });
    return values;
  } catch {
    return fail("알 수 없는 옵션입니다. 사용법은 eval/run.ts 맨 위를 보세요.");
  }
}

const args = options();
const runs = Number(args.runs);
const maxTokens = Number(args["max-tokens"]);
if (!Number.isInteger(runs) || runs < 1 || runs > 10)
  fail("--runs 는 1~10 의 정수");
if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 5_000_000)
  fail("--max-tokens 는 1~5000000 의 정수");
const group = GROUPS.find((g) => g === args.group);
if (args.group !== undefined && group === undefined)
  fail(`--group 은 ${GROUPS.join(", ")} 중 하나`);
const cases = CASES.filter((c) => group === undefined || c.group === group);

for (const line of countLines(cases)) console.log(line);
console.log(`live ${args.live ? "on" : "off"}`);
if (!args.live) process.exit(0);

// 환경변수와 키는 실제로 부를 때만 읽는다. 오류 원문에는 키가 섞일 수 있어 출력하지 않는다.
const { getProvider } = await import("@jarvis/llm/provider").catch(() =>
  fail("환경변수 검증 실패. .env.local 과 STT_PROVIDER·TTS_PROVIDER 를 확인"),
);
const startedAt = new Date();
const report = await runEval({
  provider: getProvider(),
  cases,
  runs,
  maxTokens,
  onTurn: (done, total) => {
    if (done % 20 === 0 || done === total) console.log(`… ${done}/${total}`);
  },
}).catch((error: unknown) =>
  fail(`실행 실패: ${error instanceof Error ? error.name : "unknown"}`),
);
for (const line of reportLines(report)) console.log(line);

const dir = new URL("./results/", import.meta.url);
const file = `${startedAt.toISOString().replace(/[:.]/g, "-")}.json`;
try {
  await mkdir(dir, { recursive: true });
  await writeFile(new URL(file, dir), JSON.stringify(report, null, 2));
} catch {
  fail("결과 파일을 쓰지 못함");
}
console.log(`원본: apps/web/eval/results/${file}`);
process.exit(exitCode(report));

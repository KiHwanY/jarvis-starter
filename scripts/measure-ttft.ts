/**
 * AC1: POST /api/chat 에서 "요청 전송 ~ 첫 delta 줄 수신" 시간(ms)을 측정한다.
 * 사용: bun scripts/measure-ttft.ts [--runs 5] [--url http://localhost:3000] [--threshold 1000] [--question "지금 몇 시야?"]
 * 워밍업 1회는 버리고, 각 회차는 새 대화. 중앙값이 threshold 이하이면 exit 0, 초과면 exit 1.
 * 주의: LLM_PROVIDER=anthropic 이면 실제 API 호출(과금)이 runs+1 회 발생한다.
 */

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const value = i >= 0 ? process.argv[i + 1] : undefined;
  return value ?? fallback;
}

const runs = Number(arg("runs", "5"));
const baseUrl = arg("url", "http://localhost:3000");
const threshold = Number(arg("threshold", "1000"));
if (!Number.isInteger(runs) || runs < 1) {
  console.error("--runs must be a positive integer");
  process.exit(2);
}
if (!Number.isFinite(threshold) || threshold <= 0) {
  console.error("--threshold must be a positive number");
  process.exit(2);
}
const question = arg("question", "한 문장으로 인사해줘");

async function measureOnce(): Promise<number> {
  const started = performance.now();
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: question }),
  });
  if (!res.ok || res.body === null) {
    throw new Error(`HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let firstDeltaMs: number | undefined;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
      if (line === "") continue;
      const event: unknown = JSON.parse(line);
      if (typeof event !== "object" || event === null || !("type" in event))
        continue;
      if (event.type === "delta" && firstDeltaMs === undefined) {
        firstDeltaMs = performance.now() - started;
      }
      if (event.type === "error") {
        throw new Error(`stream error event: ${line}`);
      }
    }
  }
  if (firstDeltaMs === undefined) throw new Error("no delta received");
  return firstDeltaMs;
}

function median(values: number[]): number {
  if (values.length === 0) throw new Error("no measurements");
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  const lower = sorted[mid - 1] ?? upper;
  return sorted.length % 2 === 0 ? (lower + upper) / 2 : upper;
}

const warmup = await measureOnce();
console.log(`warmup: ${warmup.toFixed(0)}ms (discarded)`);
const results: number[] = [];
for (let i = 1; i <= runs; i++) {
  const ms = await measureOnce();
  results.push(ms);
  console.log(`run ${i}: ${ms.toFixed(0)}ms`);
}
const m = median(results);
console.log(
  `median: ${m.toFixed(0)}ms (threshold ${threshold}ms) → ${m <= threshold ? "PASS" : "FAIL"}`,
);
process.exit(m <= threshold ? 0 : 1);

export {};

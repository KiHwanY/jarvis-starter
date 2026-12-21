import { describe, expect, it } from "vitest";
import { createNdjsonParser } from "./ndjson";

const META =
  '{"type":"meta","conversationId":"11111111-1111-4111-8111-111111111111"}';

describe("createNdjsonParser", () => {
  it("parses complete lines in one chunk", () => {
    const p = createNdjsonParser();
    expect(
      p.push(`${META}\n{"type":"delta","text":"안"}\n{"type":"done"}\n`),
    ).toEqual([
      { type: "meta", conversationId: "11111111-1111-4111-8111-111111111111" },
      { type: "delta", text: "안" },
      { type: "done" },
    ]);
  });

  it("joins a line split across chunks (including mid multi-byte text)", () => {
    const p = createNdjsonParser();
    expect(p.push('{"type":"delta","te')).toEqual([]);
    expect(p.push('xt":"녕하')).toEqual([]);
    expect(p.push('세요"}\n{"type":')).toEqual([
      { type: "delta", text: "녕하세요" },
    ]);
    expect(p.push('"done"}\n')).toEqual([{ type: "done" }]);
  });

  it("ignores blank lines, broken JSON and lines that do not match the schema", () => {
    const p = createNdjsonParser();
    const out = p.push(
      '\n\n{broken\n{"type":"unknown"}\n{"type":"delta"}\n{"type":"delta","text":"ok"}\n',
    );
    expect(out).toEqual([{ type: "delta", text: "ok" }]);
  });

  it("validates error events and rejects unknown error codes", () => {
    const p = createNdjsonParser();
    expect(
      p.push(
        '{"type":"error","code":"timeout","message":"m"}\n{"type":"error","code":"x","message":"m"}\n',
      ),
    ).toEqual([{ type: "error", code: "timeout", message: "m" }]);
  });

  it("flushes a final line without a trailing newline", () => {
    const p = createNdjsonParser();
    expect(p.push('{"type":"done"}')).toEqual([]);
    expect(p.flush()).toEqual([{ type: "done" }]);
    expect(p.flush()).toEqual([]);
  });
});

describe("tool events", () => {
  it("accepts running and finished tool lines", () => {
    const p = createNdjsonParser();
    expect(
      p.push(
        '{"type":"tool","id":"c1","name":"save_memo","status":"running"}\n' +
          '{"type":"tool","id":"c1","name":"save_memo","status":"ok","summary":"메모 저장 · 우유"}\n',
      ),
    ).toEqual([
      { type: "tool", id: "c1", name: "save_memo", status: "running" },
      {
        type: "tool",
        id: "c1",
        name: "save_memo",
        status: "ok",
        summary: "메모 저장 · 우유",
      },
    ]);
  });

  it("drops tool lines with an unknown status or an oversized summary", () => {
    const p = createNdjsonParser();
    const long = "가".repeat(501);
    expect(
      p.push(
        '{"type":"tool","id":"c1","name":"x","status":"bogus"}\n' +
          `{"type":"tool","id":"c1","name":"x","status":"ok","summary":"${long}"}\n` +
          '{"type":"done"}\n',
      ),
    ).toEqual([{ type: "done" }]);
  });

  it("accepts the daily_limit error code", () => {
    const p = createNdjsonParser();
    expect(
      p.push('{"type":"error","code":"daily_limit","message":"m"}\n'),
    ).toEqual([{ type: "error", code: "daily_limit", message: "m" }]);
  });
});

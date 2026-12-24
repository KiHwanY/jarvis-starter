import { describe, expect, it } from "vitest";
import { INTERRUPTED_REPLY } from "../context";
import {
  buildSystemPrompt,
  SYSTEM_PROMPT,
  VOICE_PROMPT_SUFFIX,
} from "./system";

const NOW = new Date("2026-12-22T15:30:00Z");

describe("buildSystemPrompt", () => {
  it("adds the current KST date, weekday and time", () => {
    const prompt = buildSystemPrompt({ now: NOW });
    expect(prompt.startsWith(SYSTEM_PROMPT)).toBe(true);
    expect(prompt).toContain("2026년 12월 23일 (수) 오전 12:30");
    expect(prompt).not.toContain(VOICE_PROMPT_SUFFIX);
  });

  it("tells the state of recent confirmations without any target content", () => {
    const action = {
      kind: "delete_memo" as const,
      status: "pending" as const,
      createdAt: NOW,
      detail: "비밀 메모",
    };
    const prompt = buildSystemPrompt({ now: NOW, actions: [action] });
    expect(prompt).toContain(
      "- 메모 삭제, 2026년 12월 23일 (수) 오전 12:30 요청: 확인 대기 중",
    );
    expect(prompt).not.toContain("비밀 메모");
    expect(
      buildSystemPrompt({
        now: NOW,
        actions: [{ kind: "delete_event", status: "done", createdAt: NOW }],
      }),
    ).toContain("- 일정 삭제, 2026년 12월 23일 (수) 오전 12:30 요청: 사용자가");
    expect(buildSystemPrompt({ now: NOW, actions: [] })).toBe(
      buildSystemPrompt({ now: NOW }),
    );
  });

  it("explains the marker for interrupted requests", () => {
    expect(SYSTEM_PROMPT).toContain(`"${INTERRUPTED_REPLY}"`);
  });

  it("treats text like no inputMode and appends the voice rules for voice", () => {
    const text = buildSystemPrompt({ now: NOW, inputMode: "text" });
    expect(text).toBe(buildSystemPrompt({ now: NOW }));
    expect(buildSystemPrompt({ now: NOW, inputMode: "voice" })).toBe(
      `${text}\n\n${VOICE_PROMPT_SUFFIX}`,
    );
  });
});

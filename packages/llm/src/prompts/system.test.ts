import { describe, expect, it } from "vitest";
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

  it("treats text like no inputMode and appends the voice rules for voice", () => {
    const text = buildSystemPrompt({ now: NOW, inputMode: "text" });
    expect(text).toBe(buildSystemPrompt({ now: NOW }));
    expect(buildSystemPrompt({ now: NOW, inputMode: "voice" })).toBe(
      `${text}\n\n${VOICE_PROMPT_SUFFIX}`,
    );
  });
});

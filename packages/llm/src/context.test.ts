import { describe, expect, it } from "vitest";
import { buildContext, INTERRUPTED_REPLY } from "./context";
import type { ChatMessage } from "./types";

const u = (content: string): ChatMessage => ({ role: "user", content });
const a = (content: string): ChatMessage => ({ role: "assistant", content });

describe("buildContext", () => {
  it("keeps only the most recent maxMessages", () => {
    const history = [u("1"), a("2"), u("3"), a("4"), u("5")];
    expect(buildContext(history, { maxMessages: 3 })).toEqual([
      u("3"),
      a("4"),
      u("5"),
    ]);
  });

  it("drops older messages once the character budget is exceeded", () => {
    const history = [u("aaaa"), a("bbbb"), u("cccc")];
    // cccc 만 7자 예산에 들어간다
    expect(buildContext(history, { maxChars: 7 })).toEqual([u("cccc")]);
    // bbbb + cccc = 8 이 들어가지만, 앞쪽 assistant 는 제거된다
    expect(buildContext(history, { maxChars: 8 })).toEqual([u("cccc")]);
    expect(buildContext(history, { maxChars: 12 })).toEqual(history);
  });

  it("always keeps the last message even if it alone exceeds the budget", () => {
    expect(buildContext([u("x".repeat(50))], { maxChars: 10 })).toEqual([
      u("x".repeat(50)),
    ]);
  });

  it("separates unanswered user messages instead of merging them", () => {
    const history = [u("stopped"), u("failed"), u("now")];
    expect(buildContext(history)).toEqual([
      u("stopped"),
      a(INTERRUPTED_REPLY),
      u("failed"),
      a(INTERRUPTED_REPLY),
      u("now"),
    ]);
  });

  it("separates unanswered messages that remain after trimming", () => {
    const history = [u("1"), a("2"), u("3"), u("4")];
    expect(buildContext(history, { maxMessages: 2 })).toEqual([
      u("3"),
      a(INTERRUPTED_REPLY),
      u("4"),
    ]);
  });

  it("merges consecutive assistant messages with a blank line", () => {
    expect(buildContext([u("q"), a("reply"), a("more")])).toEqual([
      u("q"),
      a("reply\n\nmore"),
    ]);
  });

  it("removes leading assistant messages so the context starts with user", () => {
    expect(buildContext([a("hi"), u("q")])).toEqual([u("q")]);
  });

  it("does not mutate the input history", () => {
    const history = [u("a"), u("b")];
    buildContext(history);
    expect(history).toEqual([u("a"), u("b")]);
  });

  it("returns an empty array for empty history", () => {
    expect(buildContext([])).toEqual([]);
  });
});

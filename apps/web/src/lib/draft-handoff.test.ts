import { beforeEach, describe, expect, it } from "vitest";
import { clearDraft, draftFor, handOffDraft } from "./draft-handoff";

describe("draft-handoff", () => {
  beforeEach(clearDraft);

  it("같은 대화에만 넘겨준다", () => {
    handOffDraft("a", "쓰던 글");
    expect(draftFor("a")).toBe("쓰던 글");
    expect(draftFor("b")).toBe("");
    expect(draftFor(undefined)).toBe("");
  });

  it("지우면 남지 않는다", () => {
    handOffDraft("a", "쓰던 글");
    clearDraft();
    expect(draftFor("a")).toBe("");
  });

  it("대화 id 가 없으면 넘기지 않는다", () => {
    handOffDraft(undefined, "쓰던 글");
    expect(draftFor(undefined)).toBe("");
  });
});

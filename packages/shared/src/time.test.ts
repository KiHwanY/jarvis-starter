import { describe, expect, it } from "vitest";
import { formatKst, toKstIso, USER_TIME_ZONE } from "./time";

describe("time (Asia/Seoul)", () => {
  it("uses Asia/Seoul", () => {
    expect(USER_TIME_ZONE).toBe("Asia/Seoul");
  });

  it("UTC 15:30 → KST 다음날 00:30", () => {
    const at = new Date("2026-12-21T15:30:00Z");
    expect(toKstIso(at)).toBe("2026-12-22T00:30:00+09:00");
    expect(formatKst(at)).toBe("2026년 12월 22일 (화) 오전 12:30");
  });

  it("formats an afternoon time", () => {
    const at = new Date("2026-12-21T05:03:09Z");
    expect(toKstIso(at)).toBe("2026-12-21T14:03:09+09:00");
    expect(formatKst(at)).toBe("2026년 12월 21일 (월) 오후 2:03");
  });
});

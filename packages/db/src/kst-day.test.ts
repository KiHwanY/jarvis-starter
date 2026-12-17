import { describe, expect, it } from "vitest";
import { kstDay } from "./kst-day";

describe("kstDay", () => {
  it("uses Asia/Seoul midnight as the day boundary", () => {
    // 2026-12-17 14:59:59Z = 2026-12-17 23:59:59 KST
    expect(kstDay(new Date("2026-12-17T14:59:59Z"))).toBe("2026-12-17");
    // 2026-12-17 15:00:00Z = 2026-12-18 00:00:00 KST
    expect(kstDay(new Date("2026-12-17T15:00:00Z"))).toBe("2026-12-18");
  });

  it("handles year boundaries", () => {
    expect(kstDay(new Date("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
  });
});

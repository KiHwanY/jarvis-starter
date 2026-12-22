import { describe, expect, it } from "vitest";
import {
  formatKst,
  formatKstDate,
  parseKstLocal,
  toKstIso,
  USER_TIME_ZONE,
} from "./time";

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

describe("parseKstLocal", () => {
  it("reads KST date-times and dates", () => {
    expect(parseKstLocal("2026-12-24T15:00")).toEqual({
      at: new Date("2026-12-24T06:00:00Z"),
      allDay: false,
    });
    expect(parseKstLocal("2026-12-24")).toEqual({
      at: new Date("2026-12-23T15:00:00Z"),
      allDay: true,
    });
    expect(parseKstLocal("2028-02-29")).not.toBeNull();
  });

  it.each([
    "2026-02-30",
    "2027-02-29",
    "2026-13-01",
    "2026-12-24T24:00",
    "2026-12-24T25:00",
    "2026-12-24T15:60",
    "2026-12-24T15:00Z",
    "2026-12-24T15:00:00",
    "2026-12-24T15:00+09:00",
    "0026-12-24",
    " 2026-12-24",
    "내일",
    "",
  ])("rejects %j", (text) => {
    expect(parseKstLocal(text)).toBeNull();
  });

  it("shows past dates as they were entered despite historic offsets", () => {
    const summer = parseKstLocal("1988-08-08T15:00");
    expect(summer && formatKst(summer.at)).toBe(
      "1988년 8월 8일 (월) 오후 3:00",
    );
    const old = parseKstLocal("1958-03-01");
    expect(old && formatKstDate(old.at)).toBe("1958년 3월 1일 (토)");
  });

  it("formatKstDate drops the time and uses the KST day", () => {
    expect(formatKstDate(new Date("2026-12-21T15:30:00Z"))).toBe(
      "2026년 12월 22일 (화)",
    );
  });
});

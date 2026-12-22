import { describe, expect, it } from "vitest";
import {
  assertNonNegativeInteger,
  assertPositiveInteger,
  assertTokenCount,
  assertUsageLimits,
} from "./usage-guards";

describe("assertUsageLimits", () => {
  it("accepts positive integers", () => {
    expect(() =>
      assertUsageLimits({ requests: 1, tokens: 300_000 }),
    ).not.toThrow();
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects %s (첫 INSERT 경로의 한도 우회 방지)",
    (bad) => {
      expect(() => assertUsageLimits({ requests: bad, tokens: 10 })).toThrow(
        RangeError,
      );
      expect(() => assertUsageLimits({ requests: 10, tokens: bad })).toThrow(
        RangeError,
      );
    },
  );
});

describe("assertTokenCount", () => {
  it("accepts zero and positive integers", () => {
    expect(() => assertTokenCount(0)).not.toThrow();
    expect(() => assertTokenCount(1234)).not.toThrow();
  });

  it.each([-1, 0.5, Number.NaN])(
    "rejects %s (사용량 감소·컬럼 에러 방지)",
    (bad) => {
      expect(() => assertTokenCount(bad)).toThrow(RangeError);
    },
  );
});

describe("voice usage guards", () => {
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "assertPositiveInteger rejects %s and names the field",
    (bad) => {
      expect(() => assertPositiveInteger("tts chars", bad)).toThrow(
        "tts chars must be a positive integer",
      );
    },
  );

  it("assertNonNegativeInteger allows zero but not fractions or negatives", () => {
    expect(() => assertNonNegativeInteger("stt seconds", 0)).not.toThrow();
    for (const bad of [-1, 2.4, Number.NaN]) {
      expect(() => assertNonNegativeInteger("stt seconds", bad)).toThrow(
        RangeError,
      );
    }
  });
});

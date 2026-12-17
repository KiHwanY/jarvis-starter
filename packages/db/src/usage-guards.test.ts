import { describe, expect, it } from "vitest";
import { assertTokenCount, assertUsageLimits } from "./usage-guards";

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

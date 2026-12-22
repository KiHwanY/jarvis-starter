import { describe, expect, it } from "vitest";
import {
  createAddressOnlyState,
  isAddressOnly,
  withoutMark,
} from "./history-mark";

describe("history-mark", () => {
  it("주소만 바꾼 기록을 알아본다(Next 가 값을 더 넣어도)", () => {
    expect(isAddressOnly({ ...createAddressOnlyState(), __NA: true })).toBe(
      true,
    );
  });

  it("부를 때마다 새 객체를 준다(Next 가 써 넣은 값이 다음 대화로 새지 않게)", () => {
    Object.assign(createAddressOnlyState(), { __NA: true });
    expect(createAddressOnlyState()).not.toHaveProperty("__NA");
  });

  it("보통 기록과 빈 상태는 해당하지 않는다", () => {
    for (const state of [null, undefined, "x", {}, { __NA: true }])
      expect(isAddressOnly(state)).toBe(false);
  });

  it("표시만 지우고 나머지는 남긴다", () => {
    const state = withoutMark({ ...createAddressOnlyState(), __NA: true });
    expect(state).toEqual({ __NA: true });
    expect(isAddressOnly(state)).toBe(false);
  });
});

import { expect, it } from "vitest";
import { keyboardArea } from "./visible-area";

const viewport = (height: number, offsetTop = 0, scale = 1) => ({
  height,
  offsetTop,
  scale,
});

it("returns the area left above the keyboard", () => {
  expect(keyboardArea(760, viewport(420.4, 88.6))).toEqual({
    height: 420,
    top: 89,
  });
});

it.each([
  ["키보드 없음", 760, viewport(760)],
  ["주소창만 바뀜", 760, viewport(661)],
  ["손가락으로 확대", 760, viewport(380, 0, 2)],
])("returns null: %s", (_label, layoutHeight, vv) => {
  expect(keyboardArea(layoutHeight, vv)).toBeNull();
});

it("never moves the screen down past the top", () => {
  expect(keyboardArea(760, viewport(420, -30))?.top).toBe(0);
});

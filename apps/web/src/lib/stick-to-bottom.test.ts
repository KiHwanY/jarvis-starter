import { expect, it } from "vitest";
import { shouldStickToBottom } from "./stick-to-bottom";

const size = (width: number, height: number) => ({ width, height });
const before = size(350, 400);

it.each([
  ["맨 아래", 600, true],
  ["거의 맨 아래", 560, true],
  ["위쪽을 읽는 중", 300, false],
])("키보드가 올라옴: %s", (_label, scrollTop, expected) => {
  const list = { scrollHeight: 1000, scrollTop };
  expect(shouldStickToBottom(list, before, size(350, 175))).toBe(expected);
});

it("leaves the position alone when the list grows or the screen turns", () => {
  const list = { scrollHeight: 1000, scrollTop: 600 };
  expect(shouldStickToBottom(list, before, size(350, 500))).toBe(false);
  expect(shouldStickToBottom(list, before, size(700, 175))).toBe(false);
});

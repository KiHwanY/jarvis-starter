import { expect, it } from "vitest";
import { isJsonRequest } from "./is-json";

it.each([
  ["application/json", true],
  ["Application/JSON; charset=utf-8", true],
  ["text/plain", false],
  ["text/plain, application/json", false],
  [null, false],
])("isJsonRequest(%s) → %s", (type, expected) => {
  const headers: Record<string, string> =
    type === null ? {} : { "content-type": type };
  expect(isJsonRequest(new Request("http://localhost/", { headers }))).toBe(
    expected,
  );
});

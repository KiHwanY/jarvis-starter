import { expect, it } from "vitest";
import { memoFingerprint } from "./fingerprint";

const memo = { id: "a", content: "우유", createdAt: new Date(0) };

it("is stable for the same memo and changes with every shown field", () => {
  const base = memoFingerprint(memo);
  expect(memoFingerprint({ ...memo })).toBe(base);
  for (const change of [
    { id: "b" },
    { content: "우유 " },
    { createdAt: new Date(1) },
  ]) {
    expect(memoFingerprint({ ...memo, ...change })).not.toBe(base);
  }
});

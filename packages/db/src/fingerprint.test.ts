import { expect, it } from "vitest";
import { eventFingerprint, memoFingerprint } from "./fingerprint";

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

it("changes with every shown field of an event", () => {
  const event = {
    id: "a",
    title: "치과",
    allDay: false,
    startsAt: new Date(0),
    endsAt: null,
  };
  const base = eventFingerprint(event);
  expect(eventFingerprint({ ...event })).toBe(base);
  for (const change of [
    { id: "b" },
    { title: "치과 " },
    { allDay: true },
    { startsAt: new Date(1) },
    { endsAt: new Date(1) },
  ]) {
    expect(eventFingerprint({ ...event, ...change })).not.toBe(base);
  }
});

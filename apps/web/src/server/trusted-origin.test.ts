import { expect, it } from "vitest";
import { isTrustedOrigin } from "./trusted-origin";

it.each([
  ["http://localhost:3000", "localhost:3000", true],
  ["http://127.0.0.1:3000", "127.0.0.1:3000", true],
  ["https://evil.example", "localhost:3000", false],
  ["http://evil.example:3000", "evil.example:3000", false], // DNS 리바인딩
  ["http://localhost:4000", "localhost:3000", false], // 같은 컴퓨터의 다른 서버
  ["http://localhost.evil.example:3000", "localhost.evil.example:3000", false],
  ["null", "localhost:3000", false],
  [null, "localhost:3000", false],
  ["http://localhost:3000", null, false],
])("origin %s, host %s → %s", (origin, host, expected) => {
  const headers = new Headers();
  if (origin !== null) headers.set("origin", origin);
  if (host !== null) headers.set("host", host);
  expect(isTrustedOrigin(headers)).toBe(expected);
});

it.each([
  ["https://jarvis.example.ts.net", "jarvis.example.ts.net", true],
  ["http://jarvis.example.ts.net", "jarvis.example.ts.net", false],
  ["https://evil.example", "jarvis.example.ts.net", false],
  ["https://jarvis.example.ts.net", "evil.example", false],
  ["http://localhost:3000", "localhost:3000", false], // 배포하면 전용망 주소로만
])("deployed: origin %s, host %s → %s", (origin, host, expected) => {
  expect(
    isTrustedOrigin(
      new Headers({ origin, host }),
      "https://jarvis.example.ts.net",
    ),
  ).toBe(expected);
});

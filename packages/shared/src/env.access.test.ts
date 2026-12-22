import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "./env.schema";

const BASE = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  LLM_PROVIDER: "fake",
  WEB_SEARCH_PROVIDER: "fake",
  STT_PROVIDER: "off",
  TTS_PROVIDER: "off",
};
const ORIGIN = "https://jarvis.example.ts.net";
const LOGIN = "me@example.com";

function failedKeys(source: Record<string, string>): readonly string[] {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) return error.keys;
    throw error;
  }
  return [];
}

describe("access settings", () => {
  it("accepts both or neither, and treats empty lines as unset", () => {
    const set = parseEnv({
      ...BASE,
      APP_ORIGIN: ORIGIN,
      APP_ALLOWED_LOGIN: LOGIN,
    });
    expect([set.APP_ORIGIN, set.APP_ALLOWED_LOGIN]).toEqual([ORIGIN, LOGIN]);
    const unset = parseEnv({ ...BASE, APP_ORIGIN: "", APP_ALLOWED_LOGIN: "" });
    expect(unset.APP_ORIGIN).toBeUndefined();
  });

  it("names the missing one", () => {
    expect(
      failedKeys({ ...BASE, APP_ORIGIN: ORIGIN, APP_ALLOWED_LOGIN: "" }),
    ).toEqual(["APP_ALLOWED_LOGIN"]);
    expect(failedKeys({ ...BASE, APP_ALLOWED_LOGIN: LOGIN })).toEqual([
      "APP_ORIGIN",
    ]);
  });

  it.each([
    "http://jarvis.example.ts.net",
    `${ORIGIN}/`,
    `${ORIGIN}/chat`,
    `${ORIGIN}:443`,
    "https://me@jarvis.example.ts.net",
    "https://Jarvis.example.ts.net",
    "jarvis.example.ts.net",
  ])("refuses the address %s", (origin) => {
    expect(
      failedKeys({ ...BASE, APP_ORIGIN: origin, APP_ALLOWED_LOGIN: LOGIN }),
    ).toContain("APP_ORIGIN");
  });

  it("refuses a list of logins", () => {
    expect(
      failedKeys({
        ...BASE,
        APP_ORIGIN: ORIGIN,
        APP_ALLOWED_LOGIN: `${LOGIN}, other@example.com`,
      }),
    ).toContain("APP_ALLOWED_LOGIN");
  });
});

it("allows speech to be off in production without a speech key", () => {
  const env = parseEnv({
    ...BASE,
    NODE_ENV: "production",
    LLM_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "dummy-0000000000000000",
    WEB_SEARCH_PROVIDER: "tavily",
    TAVILY_API_KEY: "dummy-0000000000000000",
  });
  expect([env.STT_PROVIDER, env.TTS_PROVIDER]).toEqual(["off", "off"]);
});

import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "./env.schema";

const KEY = "sk-eleven-test-000000000000000000";
const BASE = {
  DATABASE_URL: "postgres://localhost/jarvis",
  LLM_PROVIDER: "fake",
  WEB_SEARCH_PROVIDER: "fake",
  STT_PROVIDER: "fake",
  TTS_PROVIDER: "fake",
};

function failure(source: Record<string, string | undefined>) {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error("expected parseEnv to throw");
}

describe("parseEnv — speech settings", () => {
  it.each(["STT_PROVIDER", "TTS_PROVIDER"])(
    "requires %s (no default)",
    (key) => {
      expect(failure({ ...BASE, [key]: undefined }).keys).toEqual([key]);
      expect(failure({ ...BASE, [key]: "" }).keys).toEqual([key]);
    },
  );

  it("applies default limits, treating empty lines as unset", () => {
    for (const value of [undefined, ""]) {
      const env = parseEnv({
        ...BASE,
        VOICE_DAILY_STT_REQUEST_LIMIT: value,
        VOICE_DAILY_STT_SECOND_LIMIT: value,
        VOICE_DAILY_TTS_CHAR_LIMIT: value,
      });
      expect(env.VOICE_DAILY_STT_REQUEST_LIMIT).toBe(100);
      expect(env.VOICE_DAILY_STT_SECOND_LIMIT).toBe(1800);
      expect(env.VOICE_DAILY_TTS_CHAR_LIMIT).toBe(10_000);
    }
  });

  it("rejects non-positive limits", () => {
    expect(failure({ ...BASE, VOICE_DAILY_TTS_CHAR_LIMIT: "0" }).keys).toEqual([
      "VOICE_DAILY_TTS_CHAR_LIMIT",
    ]);
  });

  it("requires ELEVENLABS_API_KEY when either provider is elevenlabs", () => {
    expect(failure({ ...BASE, STT_PROVIDER: "elevenlabs" }).keys).toEqual([
      "ELEVENLABS_API_KEY",
    ]);
    expect(
      failure({ ...BASE, TTS_PROVIDER: "elevenlabs", TTS_VOICE_ID: "abc123" })
        .keys,
    ).toEqual(["ELEVENLABS_API_KEY"]);
  });

  it("requires TTS_VOICE_ID only for elevenlabs TTS", () => {
    expect(
      failure({
        ...BASE,
        TTS_PROVIDER: "elevenlabs",
        ELEVENLABS_API_KEY: KEY,
        TTS_VOICE_ID: "",
      }).keys,
    ).toEqual(["TTS_VOICE_ID"]);
    expect(
      parseEnv({
        ...BASE,
        STT_PROVIDER: "elevenlabs",
        ELEVENLABS_API_KEY: KEY,
      }).TTS_VOICE_ID,
    ).toBeUndefined();
  });

  it("rejects a voice id that could change the request path", () => {
    expect(failure({ ...BASE, TTS_VOICE_ID: "../v1/user" }).keys).toEqual([
      "TTS_VOICE_ID",
    ]);
  });

  it("never includes the key value in the error message", () => {
    const error = failure({
      ...BASE,
      STT_PROVIDER: "elevenlabs",
      ELEVENLABS_API_KEY: "sk-SHORT",
    });
    expect(error.keys).toEqual(["ELEVENLABS_API_KEY"]);
    expect(error.message).not.toContain("sk-SHORT");
  });

  it("rejects fake speech in production", () => {
    expect(
      failure({
        ...BASE,
        NODE_ENV: "production",
        LLM_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "sk-ant-test-0000000000000000000000",
        WEB_SEARCH_PROVIDER: "tavily",
        TAVILY_API_KEY: "tvly-test-00000000000000000000",
      }).keys,
    ).toEqual(["STT_PROVIDER", "TTS_PROVIDER"]);
  });
});

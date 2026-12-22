import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "./env.schema";

const KEY = "pa-test-000000000000000000";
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

describe("parseEnv — embedding settings", () => {
  it("is off by default, so nothing leaves the server", () => {
    for (const value of [undefined, ""]) {
      const env = parseEnv({
        ...BASE,
        EMBEDDING_PROVIDER: value,
        VOYAGE_BASE_URL: value,
        EMBEDDING_MODEL: value,
        EMBEDDING_DAILY_CHAR_LIMIT: value,
      });
      expect(env.EMBEDDING_PROVIDER).toBe("off");
      expect(env.VOYAGE_BASE_URL).toBe("https://api.voyageai.com");
      expect(env.EMBEDDING_MODEL).toBeUndefined();
      expect(env.EMBEDDING_DAILY_CHAR_LIMIT).toBe(500_000);
    }
  });

  it("requires VOYAGE_API_KEY for voyage and never shows its value", () => {
    const voyage = { ...BASE, EMBEDDING_PROVIDER: "voyage" };
    expect(failure(voyage).keys).toEqual(["VOYAGE_API_KEY"]);
    const short = failure({ ...voyage, VOYAGE_API_KEY: "pa-SHORT" });
    expect(short.message).not.toContain("pa-SHORT");
    expect(parseEnv({ ...voyage, VOYAGE_API_KEY: KEY }).VOYAGE_API_KEY).toBe(
      KEY,
    );
  });

  it("sends the key only to the two known hosts", () => {
    expect(
      failure({ ...BASE, VOYAGE_BASE_URL: "https://evil.example" }).keys,
    ).toEqual(["VOYAGE_BASE_URL"]);
  });

  it("rejects the fake client in production", () => {
    expect(
      failure({ ...BASE, NODE_ENV: "production", EMBEDDING_PROVIDER: "fake" })
        .keys,
    ).toContain("EMBEDDING_PROVIDER");
  });
});

import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "./env.schema";

const VALID_URL = "postgres://jarvis:s3cret-value@localhost:5432/jarvis";
const FAKE_KEY = "sk-ant-test-0000000000000000000000";
const FAKE_TAVILY_KEY = "tvly-test-00000000000000000000";
const BASE = {
  DATABASE_URL: VALID_URL,
  LLM_PROVIDER: "fake",
  WEB_SEARCH_PROVIDER: "fake",
  STT_PROVIDER: "fake",
  TTS_PROVIDER: "fake",
};

/** production 은 fake 음성을 거부하므로, 다른 키만 확인하는 테스트에 함께 넣는다. */
const REAL_SPEECH = {
  STT_PROVIDER: "elevenlabs",
  TTS_PROVIDER: "elevenlabs",
  ELEVENLABS_API_KEY: "sk-eleven-test-000000000000000000",
  TTS_VOICE_ID: "voice123",
};

function captureError(fn: () => unknown): EnvValidationError {
  try {
    fn();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected parseEnv to throw");
}

describe("parseEnv", () => {
  it("parses valid env and applies defaults", () => {
    expect(parseEnv(BASE)).toEqual({
      NODE_ENV: "development",
      DATABASE_URL: VALID_URL,
      LLM_PROVIDER: "fake",
      LLM_DAILY_REQUEST_LIMIT: 200,
      LLM_DAILY_TOKEN_LIMIT: 300_000,
      WEB_SEARCH_PROVIDER: "fake",
      STT_PROVIDER: "fake",
      TTS_PROVIDER: "fake",
      VOICE_DAILY_STT_REQUEST_LIMIT: 100,
      VOICE_DAILY_STT_SECOND_LIMIT: 1800,
      VOICE_DAILY_TTS_CHAR_LIMIT: 10_000,
      EMBEDDING_PROVIDER: "off",
      VOYAGE_BASE_URL: "https://api.voyageai.com",
      EMBEDDING_DAILY_CHAR_LIMIT: 500_000,
    });
  });

  it("accepts postgresql:// scheme and explicit NODE_ENV", () => {
    const env = parseEnv({
      ...BASE,
      DATABASE_URL: "postgresql://localhost/jarvis",
      NODE_ENV: "test",
    });
    expect(env.NODE_ENV).toBe("test");
  });

  it("throws naming DATABASE_URL when it is missing", () => {
    const error = captureError(() =>
      parseEnv({ ...BASE, DATABASE_URL: undefined }),
    );
    expect(error.keys).toEqual(["DATABASE_URL"]);
    expect(error.message).toContain("DATABASE_URL");
  });

  it("throws when DATABASE_URL is empty", () => {
    expect(
      captureError(() => parseEnv({ ...BASE, DATABASE_URL: "" })).keys,
    ).toEqual(["DATABASE_URL"]);
  });

  it("throws when DATABASE_URL is not a postgres URL", () => {
    expect(
      captureError(() => parseEnv({ ...BASE, DATABASE_URL: "not a url" })).keys,
    ).toEqual(["DATABASE_URL"]);
    expect(
      captureError(() =>
        parseEnv({ ...BASE, DATABASE_URL: "https://user:pw@example.com/db" }),
      ).keys,
    ).toEqual(["DATABASE_URL"]);
  });

  it("throws when NODE_ENV is not an allowed value", () => {
    expect(
      captureError(() => parseEnv({ ...BASE, NODE_ENV: "staging" })).keys,
    ).toEqual(["NODE_ENV"]);
  });

  it("never includes values in the error message", () => {
    const secretLike = "mysql://root:TOP-SECRET-123@db.internal/prod";
    const error = captureError(() =>
      parseEnv({
        ...BASE,
        DATABASE_URL: secretLike,
        NODE_ENV: "SECRET-NODE-ENV",
      }),
    );
    expect(error.keys).toEqual(["DATABASE_URL", "NODE_ENV"]);
    expect(error.message).not.toContain("TOP-SECRET-123");
    expect(error.message).not.toContain(secretLike);
    expect(error.message).not.toContain("SECRET-NODE-ENV");
  });

  it("does not leak a valid key's value when another key fails", () => {
    const error = captureError(() =>
      parseEnv({ ...BASE, NODE_ENV: "staging" }),
    );
    expect(error.message).not.toContain("s3cret-value");
    expect(error.message).not.toContain(VALID_URL);
  });
});

describe("parseEnv — LLM settings", () => {
  it("requires LLM_PROVIDER (no default)", () => {
    expect(
      captureError(() => parseEnv({ ...BASE, LLM_PROVIDER: undefined })).keys,
    ).toEqual(["LLM_PROVIDER"]);
  });

  it("requires ANTHROPIC_API_KEY when LLM_PROVIDER=anthropic, naming only the key", () => {
    const error = captureError(() =>
      parseEnv({ ...BASE, LLM_PROVIDER: "anthropic" }),
    );
    expect(error.keys).toEqual(["ANTHROPIC_API_KEY"]);
    expect(error.message).toContain("ANTHROPIC_API_KEY");
  });

  it("never includes the API key value in the error message", () => {
    const shortKey = "sk-ant-SHORT";
    const error = captureError(() =>
      parseEnv({
        ...BASE,
        LLM_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: shortKey,
      }),
    );
    expect(error.keys).toEqual(["ANTHROPIC_API_KEY"]);
    expect(error.message).not.toContain(shortKey);
  });

  it("treats empty optional keys as unset (blank .env placeholder lines)", () => {
    const env = parseEnv({ ...BASE, ANTHROPIC_API_KEY: "", LLM_MODEL: "" });
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.LLM_MODEL).toBeUndefined();
    const limits = parseEnv({
      ...BASE,
      LLM_DAILY_REQUEST_LIMIT: "",
      LLM_DAILY_TOKEN_LIMIT: "",
    });
    expect(limits.LLM_DAILY_REQUEST_LIMIT).toBe(200);
    expect(limits.LLM_DAILY_TOKEN_LIMIT).toBe(300_000);
    expect(
      captureError(() =>
        parseEnv({ ...BASE, LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "" }),
      ).keys,
    ).toEqual(["ANTHROPIC_API_KEY"]);
  });

  it("accepts anthropic with a key and an explicit model", () => {
    const env = parseEnv({
      ...BASE,
      LLM_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: FAKE_KEY,
      LLM_MODEL: "claude-haiku-5-5",
    });
    expect(env.LLM_PROVIDER).toBe("anthropic");
    expect(env.LLM_MODEL).toBe("claude-haiku-5-5");
  });

  it("rejects the fake provider in production", () => {
    expect(
      captureError(() =>
        parseEnv({
          ...BASE,
          ...REAL_SPEECH,
          NODE_ENV: "production",
          WEB_SEARCH_PROVIDER: "tavily",
          TAVILY_API_KEY: FAKE_TAVILY_KEY,
        }),
      ).keys,
    ).toEqual(["LLM_PROVIDER"]);
    expect(
      parseEnv({
        ...BASE,
        ...REAL_SPEECH,
        NODE_ENV: "production",
        LLM_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: FAKE_KEY,
        WEB_SEARCH_PROVIDER: "tavily",
        TAVILY_API_KEY: FAKE_TAVILY_KEY,
      }).LLM_PROVIDER,
    ).toBe("anthropic");
  });

  it("coerces daily limits from strings and rejects non-positive values", () => {
    const env = parseEnv({
      ...BASE,
      LLM_DAILY_REQUEST_LIMIT: "2",
      LLM_DAILY_TOKEN_LIMIT: "5000",
    });
    expect(env.LLM_DAILY_REQUEST_LIMIT).toBe(2);
    expect(env.LLM_DAILY_TOKEN_LIMIT).toBe(5000);
    expect(
      captureError(() => parseEnv({ ...BASE, LLM_DAILY_REQUEST_LIMIT: "0" }))
        .keys,
    ).toEqual(["LLM_DAILY_REQUEST_LIMIT"]);
  });
});

describe("parseEnv — web search settings", () => {
  it("requires WEB_SEARCH_PROVIDER (no default)", () => {
    expect(
      captureError(() => parseEnv({ ...BASE, WEB_SEARCH_PROVIDER: undefined }))
        .keys,
    ).toEqual(["WEB_SEARCH_PROVIDER"]);
    expect(
      captureError(() => parseEnv({ ...BASE, WEB_SEARCH_PROVIDER: "brave" }))
        .keys,
    ).toEqual(["WEB_SEARCH_PROVIDER"]);
  });

  it("requires TAVILY_API_KEY when WEB_SEARCH_PROVIDER=tavily, naming only the key", () => {
    for (const TAVILY_API_KEY of [undefined, ""]) {
      const error = captureError(() =>
        parseEnv({ ...BASE, WEB_SEARCH_PROVIDER: "tavily", TAVILY_API_KEY }),
      );
      expect(error.keys).toEqual(["TAVILY_API_KEY"]);
      expect(error.message).toContain("TAVILY_API_KEY");
    }
  });

  it("never includes the Tavily key value in the error message", () => {
    const shortKey = "tvly-SHORT";
    const error = captureError(() =>
      parseEnv({
        ...BASE,
        WEB_SEARCH_PROVIDER: "tavily",
        TAVILY_API_KEY: shortKey,
      }),
    );
    expect(error.keys).toEqual(["TAVILY_API_KEY"]);
    expect(error.message).not.toContain(shortKey);
  });

  it("accepts tavily with a key", () => {
    const env = parseEnv({
      ...BASE,
      WEB_SEARCH_PROVIDER: "tavily",
      TAVILY_API_KEY: FAKE_TAVILY_KEY,
    });
    expect(env.WEB_SEARCH_PROVIDER).toBe("tavily");
    expect(env.TAVILY_API_KEY).toBe(FAKE_TAVILY_KEY);
  });

  it("rejects fake search in production", () => {
    expect(
      captureError(() =>
        parseEnv({
          ...BASE,
          ...REAL_SPEECH,
          NODE_ENV: "production",
          LLM_PROVIDER: "anthropic",
          ANTHROPIC_API_KEY: FAKE_KEY,
        }),
      ).keys,
    ).toEqual(["WEB_SEARCH_PROVIDER"]);
  });
});

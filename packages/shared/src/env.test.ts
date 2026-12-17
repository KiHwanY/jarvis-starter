import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "./env.schema";

const VALID_URL = "postgres://jarvis:s3cret-value@localhost:5432/jarvis";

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
  it("parses valid env and defaults NODE_ENV to development", () => {
    expect(parseEnv({ DATABASE_URL: VALID_URL })).toEqual({
      NODE_ENV: "development",
      DATABASE_URL: VALID_URL,
    });
  });

  it("accepts postgresql:// scheme and explicit NODE_ENV", () => {
    const env = parseEnv({
      DATABASE_URL: "postgresql://localhost/jarvis",
      NODE_ENV: "test",
    });
    expect(env.NODE_ENV).toBe("test");
  });

  it("throws naming DATABASE_URL when it is missing", () => {
    const error = captureError(() => parseEnv({}));
    expect(error.keys).toEqual(["DATABASE_URL"]);
    expect(error.message).toContain("DATABASE_URL");
  });

  it("throws when DATABASE_URL is empty", () => {
    expect(captureError(() => parseEnv({ DATABASE_URL: "" })).keys).toEqual([
      "DATABASE_URL",
    ]);
  });

  it("throws when DATABASE_URL is not a postgres URL", () => {
    expect(
      captureError(() => parseEnv({ DATABASE_URL: "not a url" })).keys,
    ).toEqual(["DATABASE_URL"]);
    expect(
      captureError(() =>
        parseEnv({ DATABASE_URL: "https://user:pw@example.com/db" }),
      ).keys,
    ).toEqual(["DATABASE_URL"]);
  });

  it("throws when NODE_ENV is not an allowed value", () => {
    expect(
      captureError(() =>
        parseEnv({ DATABASE_URL: VALID_URL, NODE_ENV: "staging" }),
      ).keys,
    ).toEqual(["NODE_ENV"]);
  });

  it("never includes values in the error message", () => {
    const secretLike = "mysql://root:TOP-SECRET-123@db.internal/prod";
    const error = captureError(() =>
      parseEnv({ DATABASE_URL: secretLike, NODE_ENV: "SECRET-NODE-ENV" }),
    );
    expect(error.keys).toEqual(["DATABASE_URL", "NODE_ENV"]);
    expect(error.message).not.toContain("TOP-SECRET-123");
    expect(error.message).not.toContain(secretLike);
    expect(error.message).not.toContain("SECRET-NODE-ENV");
  });

  it("does not leak a valid key's value when another key fails", () => {
    const error = captureError(() =>
      parseEnv({ DATABASE_URL: VALID_URL, NODE_ENV: "staging" }),
    );
    expect(error.message).not.toContain("s3cret-value");
    expect(error.message).not.toContain(VALID_URL);
  });
});

import { describe, expect, it } from "vitest";
import { type AccessConfig, checkAccess, toAccessConfig } from "./access";

const ORIGIN = "https://jarvis.example.ts.net";
const HOST = "jarvis.example.ts.net";
const LOGIN = "me@example.com";
const TAILNET: AccessConfig = { mode: "tailnet", origin: ORIGIN, login: LOGIN };

const check = (
  config: AccessConfig,
  method: string,
  headers: Record<string, string>,
  pathname = "/chat",
) => {
  const result = checkAccess(
    { method, pathname, headers: new Headers(headers) },
    config,
  );
  return result.ok ? "ok" : result.reason;
};

describe("toAccessConfig", () => {
  it("is local without settings and tailnet with both", () => {
    expect(toAccessConfig({})).toEqual({ mode: "local" });
    expect(
      toAccessConfig({ APP_ORIGIN: ORIGIN, APP_ALLOWED_LOGIN: LOGIN }),
    ).toEqual(TAILNET);
  });

  it("stops instead of opening when only one is set", () => {
    expect(() => toAccessConfig({ APP_ORIGIN: ORIGIN })).toThrow();
    expect(() => toAccessConfig({ APP_ALLOWED_LOGIN: LOGIN })).toThrow();
  });
});

describe("local", () => {
  it.each([
    ["GET", { host: "localhost:3000" }, "ok"],
    ["GET", { host: "127.0.0.1:3000" }, "ok"],
    ["GET", { host: "evil.example:3000" }, "host"], // DNS 리바인딩
    ["GET", { host: "localhost.evil.example" }, "host"],
    ["GET", { host: "evil@localhost:3000" }, "host"],
    ["GET", {}, "host"],
    ["POST", { host: "localhost:3000" }, "ok"], // curl
    ["POST", { host: "localhost:3000", origin: "http://localhost:3000" }, "ok"],
    [
      "POST",
      { host: "localhost:3000", origin: "http://localhost:4000" },
      "origin",
    ],
    ["POST", { host: "localhost:3000", origin: "null" }, "origin"],
    [
      "DELETE",
      { host: "localhost:3000", origin: "https://evil.example" },
      "origin",
    ],
  ])("%s %j → %s", (method, headers, expected) => {
    expect(check({ mode: "local" }, method, headers)).toBe(expected);
  });
});

describe("tailnet", () => {
  const good = { host: HOST, "tailscale-user-login": LOGIN };

  it.each([
    ["GET", good, "ok"],
    ["HEAD", good, "ok"],
    ["GET", { ...good, host: HOST.toUpperCase() }, "ok"],
    ["GET", { ...good, "tailscale-user-login": "ME@Example.com" }, "ok"],
    ["GET", { ...good, host: "localhost:3000" }, "host"],
    ["GET", { ...good, host: `${HOST}:8443` }, "host"],
    ["GET", { "tailscale-user-login": LOGIN }, "host"],
    ["GET", { host: HOST }, "login"],
    ["GET", { ...good, "tailscale-user-login": "" }, "login"],
    ["GET", { ...good, "tailscale-user-login": "other@example.com" }, "login"],
    [
      "GET",
      { ...good, "tailscale-user-login": `${LOGIN}, other@example.com` },
      "login",
    ],
    ["POST", { ...good, origin: ORIGIN }, "ok"],
    ["POST", good, "origin"],
    ["POST", { ...good, origin: "https://evil.example" }, "origin"],
    ["POST", { ...good, origin: `http://${HOST}` }, "origin"],
    ["DELETE", good, "origin"],
    ["OPTIONS", good, "origin"],
  ])("%s %j → %s", (method, headers, expected) => {
    expect(check(TAILNET, method, headers)).toBe(expected);
  });

  it("answers only the health check without a login", () => {
    const direct = { host: "127.0.0.1:3000" };
    expect(check(TAILNET, "GET", direct, "/api/health")).toBe("ok");
    expect(check(TAILNET, "GET", { host: HOST }, "/api/health")).toBe("login");
    expect(check(TAILNET, "POST", direct, "/api/health")).toBe("host");
    expect(check(TAILNET, "GET", direct, "/api/health/x")).toBe("host");
    expect(check(TAILNET, "GET", direct, "/_next/static/x.js")).toBe("host");
  });
});

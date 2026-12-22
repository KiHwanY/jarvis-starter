import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@jarvis/shared/env", () => ({
  env: {
    APP_ORIGIN: "https://jarvis.example.ts.net",
    APP_ALLOWED_LOGIN: "me@example.com",
  },
}));
const proxyModule = await import("./proxy");
const { proxy } = proxyModule;

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
afterEach(() => warn.mockClear());

const request = (path: string, login: string, method = "GET") =>
  new NextRequest(`https://jarvis.example.ts.net${path}`, {
    method,
    headers: { host: "jarvis.example.ts.net", "tailscale-user-login": login },
  });

it("lets the allowed login through", () => {
  const response = proxy(request("/chat", "me@example.com"));
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(warn).not.toHaveBeenCalled();
});

it("refuses APIs with JSON and pages with text, logging only the reason", async () => {
  const api = proxy(request("/api/chat", "other@example.com"));
  expect(api.status).toBe(403);
  expect(api.headers.get("cache-control")).toBe("no-store");
  expect(await api.json()).toEqual({ error: "forbidden" });

  const page = proxy(request("/chat", "other@example.com"));
  expect(page.status).toBe(403);
  expect(await page.text()).toContain("열 수 없어요");

  expect(warn.mock.calls).toEqual([
    ["[access] denied reason=login"],
    ["[access] denied reason=login"],
  ]);
});

it("passes the method on, so writes without an origin are refused", () => {
  const response = proxy(request("/api/chat", "me@example.com", "POST"));
  expect(response.status).toBe(403);
  expect(warn).toHaveBeenCalledExactlyOnceWith("[access] denied reason=origin");
});

it("has no matcher, so no path skips the check", () => {
  expect(Object.keys(proxyModule)).toEqual(["proxy"]);
});

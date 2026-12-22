import type { ActionView } from "@jarvis/shared/actions";
import { describe, expect, it, vi } from "vitest";
import { type ActionDeps, runAction } from "./actions";

const ID = "22222222-2222-4222-8222-222222222222";
const view = (status: ActionView["status"]): ActionView => ({
  id: ID,
  kind: "delete_memo",
  detail: "",
  caption: "저장",
  status,
  expiresAt: "2026-12-22T05:13:00.000Z",
});

function makeDeps(
  resolve: ActionDeps["resolvePendingAction"] = async () => ({
    kind: "resolved",
    action: view("done"),
  }),
) {
  return {
    userId: "user-1",
    appOrigin: undefined as string | undefined,
    resolvePendingAction: vi.fn(resolve),
    log: vi.fn<(line: string) => void>(),
  };
}

function post(body: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost:3000/api/actions/${ID}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
      ...headers,
    },
    body,
  });
}
const CONFIRM = '{"decision":"confirm"}';

describe("runAction", () => {
  it("accepts only the deployed address once it is set", async () => {
    const deps = { ...makeDeps(), appOrigin: "https://jarvis.example.ts.net" };
    const deployed = post(CONFIRM, {
      origin: "https://jarvis.example.ts.net",
      host: "jarvis.example.ts.net",
    });
    expect((await runAction(post(CONFIRM), ID, deps)).status).toBe(403);
    expect(deps.resolvePendingAction).not.toHaveBeenCalled();
    expect((await runAction(deployed, ID, deps)).status).toBe(200);
  });

  it.each(["confirm", "cancel"] as const)(
    "resolves %s once",
    async (decision) => {
      const deps = makeDeps();
      const response = await runAction(
        post(JSON.stringify({ decision })),
        ID,
        deps,
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ action: view("done") });
      expect(deps.resolvePendingAction).toHaveBeenCalledExactlyOnceWith(
        "user-1",
        ID,
        decision,
      );
    },
  );

  it.each([
    [
      "text/plain",
      post(CONFIRM, { "content-type": "text/plain" }),
      ID,
      415,
      "unsupported_media",
    ],
    [
      "another site",
      post(CONFIRM, { origin: "https://evil.example" }),
      ID,
      403,
      "forbidden_origin",
    ],
    ["bad id", post(CONFIRM), "nope", 400, "invalid_request"],
    ["not json", post("{"), ID, 400, "invalid_request"],
    [
      "unknown decision",
      post('{"decision":"yes"}'),
      ID,
      400,
      "invalid_request",
    ],
    [
      "extra key",
      post('{"decision":"confirm","userId":"x"}'),
      ID,
      400,
      "invalid_request",
    ],
    [
      "oversized body",
      post(`${CONFIRM}${" ".repeat(2000)}`),
      ID,
      400,
      "invalid_request",
    ],
  ] as const)(
    "rejects %s without resolving",
    async (_name, request, id, status, error) => {
      const deps = makeDeps();
      const response = await runAction(request, id, deps);
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({
        error,
        message: expect.any(String),
      });
      expect(deps.resolvePendingAction).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["not_pending", "expired"],
    ["target_changed", "stale"],
  ] as const)("returns 409 %s with the current state", async (kind, status) => {
    const deps = makeDeps(async () => ({ kind, action: view(status) }));
    const response = await runAction(post(CONFIRM), ID, deps);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: kind,
      action: view(status),
    });
  });

  it("returns 404 for a missing action", async () => {
    const deps = makeDeps(async () => ({ kind: "not_found" }));
    expect((await runAction(post(CONFIRM), ID, deps)).status).toBe(404);
  });

  it("returns 500 without leaking the error text", async () => {
    const deps = makeDeps(async () => {
      throw new Error("Failed query: params: 비밀 메모");
    });
    const response = await runAction(post(CONFIRM), ID, deps);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("비밀");
    expect(JSON.stringify(deps.log.mock.calls)).not.toContain("비밀");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const { pingDb } = vi.hoisted(() => ({
  pingDb: vi.fn<(timeoutMs?: number) => Promise<boolean>>(),
}));

vi.mock("@jarvis/db", () => ({ pingDb }));

const { GET } = await import("./route");

beforeEach(() => {
  pingDb.mockReset();
});

describe("GET /api/health", () => {
  it("returns 200 ok when the DB answers", async () => {
    pingDb.mockResolvedValue(true);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toStrictEqual({ status: "ok", db: "ok" });
    expect(pingDb).toHaveBeenCalledWith(2000);
  });

  it("returns 503 degraded with no extra fields when the DB is down", async () => {
    pingDb.mockResolvedValue(false);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toStrictEqual({ status: "degraded", db: "error" });
  });
});

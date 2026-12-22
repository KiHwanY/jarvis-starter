import { describe, expect, it, vi } from "vitest";
import { type MemoryDeps, runDeleteMemory } from "./memories";

const ID = "22222222-2222-4222-8222-222222222222";

function makeDeps(
  remove: MemoryDeps["deleteMemory"] = async () => ({
    hiddenTurns: 2,
  }),
) {
  return {
    userId: "user-1",
    appOrigin: undefined as string | undefined,
    deleteMemory: vi.fn(remove),
    log: vi.fn<(line: string) => void>(),
  };
}

function request(
  origin: string | null = "http://localhost:3000",
  host = "localhost:3000",
): Request {
  return new Request(`http://localhost:3000/api/memories/${ID}`, {
    method: "DELETE",
    headers: {
      host,
      ...(origin === null ? {} : { origin }),
    },
  });
}

describe("runDeleteMemory", () => {
  it("accepts only the deployed address once it is set", async () => {
    const deps = { ...makeDeps(), appOrigin: "https://jarvis.example.ts.net" };
    const deployed = request(
      "https://jarvis.example.ts.net",
      "jarvis.example.ts.net",
    );
    expect((await runDeleteMemory(request(), ID, deps)).status).toBe(403);
    expect(deps.deleteMemory).not.toHaveBeenCalled();
    expect((await runDeleteMemory(deployed, ID, deps)).status).toBe(200);
  });

  it("deletes one memory of the current user", async () => {
    const deps = makeDeps();
    const response = await runDeleteMemory(request(), ID, deps);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ hiddenTurns: 2 });
    expect(deps.deleteMemory).toHaveBeenCalledExactlyOnceWith("user-1", ID);
  });

  it.each([
    ["다른 사이트", "https://evil.example"],
    ["다른 포트", "http://localhost:4000"],
    ["origin 없음", null],
  ])("rejects %s with 403 without deleting", async (_label, origin) => {
    const deps = makeDeps();
    expect((await runDeleteMemory(request(origin), ID, deps)).status).toBe(403);
    expect(deps.deleteMemory).not.toHaveBeenCalled();
  });

  it("rejects a non-UUID id with 400 without deleting", async () => {
    const deps = makeDeps();
    expect((await runDeleteMemory(request(), "1 or 1=1", deps)).status).toBe(
      400,
    );
    expect(deps.deleteMemory).not.toHaveBeenCalled();
  });

  it("returns 404 when it is already gone or belongs to someone else", async () => {
    const response = await runDeleteMemory(
      request(),
      ID,
      makeDeps(async () => null),
    );
    expect(response.status).toBe(404);
  });

  it("returns 500 and logs only the error name", async () => {
    const deps = makeDeps(async () => {
      throw new TypeError("비밀 기억");
    });
    const response = await runDeleteMemory(request(), ID, deps);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("비밀 기억");
    expect(deps.log).toHaveBeenCalledExactlyOnceWith(
      "[memory] delete failed: TypeError",
    );
  });
});

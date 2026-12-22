import { afterEach, describe, expect, it, vi } from "vitest";
import { DELETE_UNKNOWN_MESSAGE, requestMemoryDelete } from "./delete-memory";

afterEach(() => vi.unstubAllGlobals());

const reply = (status: number, body: unknown) => {
  const fetchMock = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("requestMemoryDelete", () => {
  it("sends DELETE and reports deleted", async () => {
    const fetchMock = reply(200, { hiddenTurns: 2 });
    expect(await requestMemoryDelete("id-1")).toEqual({
      kind: "deleted",
      hiddenTurns: 2,
    });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/memories/id-1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("treats an already deleted memory as gone", async () => {
    reply(404, { error: "not_found", message: "이미 지워졌어요." });
    expect(await requestMemoryDelete("id-1")).toEqual({ kind: "gone" });
  });

  it("shows the server message for other 4xx", async () => {
    reply(403, { error: "forbidden_origin", message: "안 돼요" });
    expect(await requestMemoryDelete("id-1")).toEqual({
      kind: "error",
      message: "안 돼요",
    });
  });

  it.each([
    ["500", () => reply(500, { error: "internal", message: "x" })],
    ["뜻밖의 200", () => reply(200, {})],
    ["다른 404", () => reply(404, {})],
    [
      "네트워크 오류",
      () => vi.stubGlobal("fetch", () => Promise.reject(new TypeError("x"))),
    ],
  ])("does not claim success for %s", async (_label, prepare) => {
    prepare();
    expect(await requestMemoryDelete("id-1")).toEqual({
      kind: "error",
      message: DELETE_UNKNOWN_MESSAGE,
    });
  });
});

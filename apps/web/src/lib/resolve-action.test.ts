import type { ActionView } from "@jarvis/shared/actions";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveAction, UNKNOWN_RESULT_MESSAGE } from "./resolve-action";

const action: ActionView = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "delete_memo",
  detail: "",
  caption: "저장",
  status: "done",
  expiresAt: "2026-12-22T09:00:00.000Z",
};
const unknown = { kind: "error", message: UNKNOWN_RESULT_MESSAGE };

function stubFetch(impl: () => Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(impl);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
afterEach(() => vi.unstubAllGlobals());

describe("resolveAction", () => {
  it("결정을 JSON 으로 보내고 새 상태를 돌려준다", async () => {
    const fetchMock = stubFetch(async () => Response.json({ action }));
    expect(await resolveAction(action.id, "confirm")).toEqual({
      kind: "action",
      action,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`/api/actions/${action.id}`);
    expect(init).toMatchObject({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"decision":"confirm"}',
    });
  });

  it("409 에 담긴 현재 상태를 결과로 쓴다", async () => {
    stubFetch(async () =>
      Response.json(
        { error: "not_pending", message: "이미 처리됨", action },
        { status: 409 },
      ),
    );
    expect(await resolveAction(action.id, "confirm")).toEqual({
      kind: "action",
      action,
    });
  });

  it("상태가 없는 4xx 는 서버 문구를 보여준다", async () => {
    stubFetch(async () =>
      Response.json({ error: "not_found", message: "없음" }, { status: 404 }),
    );
    expect(await resolveAction(action.id, "cancel")).toEqual({
      kind: "error",
      message: "없음",
    });
  });

  it.each([
    ["네트워크 오류", () => Promise.reject(new TypeError("failed"))],
    [
      "500",
      async () => Response.json({ message: "서버 문구" }, { status: 500 }),
    ],
    ["JSON 이 아닌 응답", async () => new Response("<html>")],
    [
      "형식이 다른 200",
      async () => Response.json({ action: { ...action, status: "?" } }),
    ],
  ])("%s 는 결과를 모른다고 알린다", async (_name, impl) => {
    stubFetch(impl);
    expect(await resolveAction(action.id, "confirm")).toEqual(unknown);
  });
});

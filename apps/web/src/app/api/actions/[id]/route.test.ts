import { expect, it, vi } from "vitest";
import type { ActionDeps } from "../../../../server/actions";

const resolvePendingAction = vi.hoisted(() =>
  vi.fn<ActionDeps["resolvePendingAction"]>(async () => ({
    kind: "not_found",
  })),
);
vi.mock("../../../../server/actions-deps", () => ({
  createActionDeps: (): ActionDeps => ({
    userId: "u",
    appOrigin: undefined,
    resolvePendingAction,
    log: () => {},
  }),
}));

const { POST } = await import("./route");

it("passes the id from the path", async () => {
  const id = "22222222-2222-4222-8222-222222222222";
  const response = await POST(
    new Request(`http://localhost:3000/api/actions/${id}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: '{"decision":"cancel"}',
    }),
    { params: Promise.resolve({ id }) },
  );
  expect(response.status).toBe(404);
  expect(resolvePendingAction).toHaveBeenCalledWith("u", id, "cancel");
});

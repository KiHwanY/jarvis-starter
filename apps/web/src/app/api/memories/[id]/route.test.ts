import { expect, it, vi } from "vitest";
import type { MemoryDeps } from "../../../../server/memories";

const deleteMemory = vi.hoisted(() =>
  vi.fn<MemoryDeps["deleteMemory"]>(async () => ({ hiddenTurns: 0 })),
);
vi.mock("../../../../server/memories-deps", () => ({
  createMemoryDeps: (): MemoryDeps => ({
    userId: "u",
    appOrigin: undefined,
    deleteMemory,
    log: () => {},
  }),
}));

const { DELETE } = await import("./route");

it("passes the id from the path", async () => {
  const id = "22222222-2222-4222-8222-222222222222";
  const response = await DELETE(
    new Request(`http://localhost:3000/api/memories/${id}`, {
      method: "DELETE",
      headers: { origin: "http://localhost:3000", host: "localhost:3000" },
    }),
    { params: Promise.resolve({ id }) },
  );
  expect(response.status).toBe(200);
  expect(deleteMemory).toHaveBeenCalledExactlyOnceWith("u", id);
});

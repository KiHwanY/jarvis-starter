import { createServer, type Server, type Socket } from "node:net";
import postgres, { type Sql } from "postgres";
import { afterEach, describe, expect, it } from "vitest";
import { pingSql } from "./ping";

const clients: Sql[] = [];
const servers: Server[] = [];
const sockets: Socket[] = [];

function client(url: string): Sql {
  const sql = postgres(url, { max: 1, connect_timeout: 5, onnotice: () => {} });
  clients.push(sql);
  return sql;
}

/** 연결은 받지만 아무 응답도 하지 않는 TCP 서버(응답 없는 DB 흉내). */
async function silentServer(): Promise<number> {
  const server = createServer((socket) => {
    sockets.push(socket);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("unexpected server address");
  }
  return address.port;
}

/** 리슨 후 바로 닫아 "닫힌 포트"를 얻는다. */
async function closedPort(): Promise<number> {
  const port = await silentServer();
  const server = servers.pop();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  return port;
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((sql) => sql.end({ timeout: 0 })));
  for (const socket of sockets.splice(0)) socket.destroy();
  await Promise.all(
    servers
      .splice(0)
      .map(
        (server) =>
          new Promise<void>((resolve) => server.close(() => resolve())),
      ),
  );
});

describe("pingSql", () => {
  it("returns false (no throw) via the error path when the port is closed", async () => {
    const port = await closedPort();
    const reasons: string[] = [];
    const started = Date.now();
    await expect(
      pingSql(client(`postgres://u:p@127.0.0.1:${port}/db`), 2000, (r) =>
        reasons.push(r),
      ),
    ).resolves.toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(reasons).toEqual(["ECONNREFUSED"]);
  });

  it("returns false within the timeout when the server never answers", async () => {
    const port = await silentServer();
    const reasons: string[] = [];
    const started = Date.now();
    await expect(
      pingSql(client(`postgres://u:p@127.0.0.1:${port}/db`), 200, (r) =>
        reasons.push(r),
      ),
    ).resolves.toBe(false);
    expect(Date.now() - started).toBeLessThan(1500);
    expect(reasons[0]).toBe("timeout");
  });
});

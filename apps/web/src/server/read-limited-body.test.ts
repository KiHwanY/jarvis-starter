import { describe, expect, it, vi } from "vitest";
import { readLimitedBody } from "./read-limited-body";

const signal = () => new AbortController().signal;

function streamRequest(
  source: UnderlyingDefaultSource<Uint8Array>,
  headers: Record<string, string> = {},
): Request {
  // duplex 는 스트림 본문에 필요하지만 DOM 타입에는 아직 없다.
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    body: new ReadableStream(source),
    headers,
    duplex: "half",
  };
  return new Request("http://localhost/x", init);
}

describe("readLimitedBody", () => {
  it("joins chunks up to exactly the limit", async () => {
    const request = streamRequest({
      start(c) {
        c.enqueue(Uint8Array.of(1, 2));
        c.enqueue(Uint8Array.of(3));
        c.close();
      },
    });
    expect(await readLimitedBody(request, 3, signal())).toEqual({
      ok: true,
      bytes: Uint8Array.of(1, 2, 3),
    });
  });

  it("returns empty bytes when there is no body", async () => {
    const request = new Request("http://localhost/x", { method: "POST" });
    expect(await readLimitedBody(request, 3, signal())).toEqual({
      ok: true,
      bytes: new Uint8Array(),
    });
  });

  it("rejects by Content-Length without reading", async () => {
    const pull = vi.fn();
    const request = streamRequest({ pull }, { "content-length": "4" });
    const pulledBefore = pull.mock.calls.length;
    expect(await readLimitedBody(request, 3, signal())).toEqual({ ok: false });
    expect(pull.mock.calls.length).toBe(pulledBefore);
  });

  it("stops an endless body right after the limit, even with a false Content-Length", async () => {
    const cancel = vi.fn();
    let sent = 0;
    const request = streamRequest(
      {
        pull(c) {
          sent += 1;
          c.enqueue(new Uint8Array(10));
        },
        cancel,
      },
      { "content-length": "1" },
    );
    expect(await readLimitedBody(request, 25, signal())).toEqual({ ok: false });
    expect(cancel).toHaveBeenCalledOnce();
    expect(sent).toBeLessThan(6);
  });

  it("throws instead of returning a cut body when aborted mid-read", async () => {
    const controller = new AbortController();
    const request = streamRequest({
      start(c) {
        c.enqueue(Uint8Array.of(1));
      },
    });
    const reading = readLimitedBody(request, 10, controller.signal);
    controller.abort(new Error("late"));
    await expect(reading).rejects.toThrow("late");
  });
});

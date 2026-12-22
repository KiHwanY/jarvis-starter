import { describe, expect, it, vi } from "vitest";
import { captureSpeechError, signal } from "../test/helpers";
import { fetchSpeech } from "./http";

const SECRET = "sk-unit-marker-0000000000000000";
const call = (fetchMock: typeof fetch, abort = signal()) =>
  fetchSpeech(fetchMock, "https://x.test", {}, abort, (r) => r.text());

describe("fetchSpeech", () => {
  it("maps a network error to upstream and drops the original error", async () => {
    const error = await captureSpeechError(
      call(
        vi.fn<typeof fetch>(async () => {
          throw new TypeError(`fetch failed ${SECRET}`);
        }),
      ),
    );
    expect(error.code).toBe("upstream");
    expect(String(error)).not.toContain(SECRET);
    expect(error.cause).toBeUndefined();
  });

  it("maps an abort during the request to aborted", async () => {
    const controller = new AbortController();
    const error = await captureSpeechError(
      call(
        vi.fn<typeof fetch>(async (_url, init) => {
          controller.abort();
          throw init?.signal?.reason;
        }),
        controller.signal,
      ),
    );
    expect(error.code).toBe("aborted");
  });

  it("maps an abort while reading the body to aborted", async () => {
    const controller = new AbortController();
    const body = new ReadableStream({
      pull(stream) {
        controller.abort();
        stream.error(new Error("cut"));
      },
    });
    const error = await captureSpeechError(
      call(
        vi.fn<typeof fetch>(async () => new Response(body)),
        controller.signal,
      ),
    );
    expect(error.code).toBe("aborted");
  });

  it("cancels an unread error body", async () => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }), {
      status: 500,
    });
    await captureSpeechError(call(vi.fn<typeof fetch>(async () => response)));
    expect(cancel).toHaveBeenCalledOnce();
  });
});

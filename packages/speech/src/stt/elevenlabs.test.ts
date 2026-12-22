import { describe, expect, it, vi } from "vitest";
import { captureSpeechError, signal } from "../../test/helpers";
import {
  createElevenLabsSttClient,
  DEFAULT_STT_MODEL,
  ELEVENLABS_STT_URL,
} from "./elevenlabs";

const KEY = "sk-unit-marker-0000000000000000";
const INPUT = {
  audio: Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3),
  format: "webm",
  language: "ko",
} as const;

const respond = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));

const transcribe = (fetchMock: typeof fetch, abort = signal()) =>
  createElevenLabsSttClient({ apiKey: KEY, fetch: fetchMock }).transcribe(
    INPUT,
    abort,
  );

describe("elevenlabs STT client", () => {
  it("posts multipart audio with the key header and maps the result", async () => {
    const fetchMock = respond({
      text: "우유 사기",
      audio_duration_secs: 2.4,
      words: [],
    });
    const abort = signal();
    expect(await transcribe(fetchMock, abort)).toEqual({
      text: "우유 사기",
      durationSeconds: 2.4,
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(ELEVENLABS_STT_URL);
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBe(abort);
    const headers = new Headers(init?.headers);
    expect(headers.get("xi-api-key")).toBe(KEY);
    // 경계 문자열은 fetch 가 정하므로 직접 넣으면 안 된다.
    expect(headers.has("content-type")).toBe(false);
    const form = init?.body as FormData;
    expect(form.get("model_id")).toBe(DEFAULT_STT_MODEL);
    expect(form.get("language_code")).toBe("ko");
    expect(form.get("tag_audio_events")).toBe("false");
    const file = form.get("file") as File;
    expect([file.name, file.type]).toEqual(["audio.webm", "audio/webm"]);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(INPUT.audio);
  });

  it("uses the configured model and reports a missing duration as null", async () => {
    const fetchMock = respond({ text: "" });
    const client = createElevenLabsSttClient({
      apiKey: KEY,
      model: "scribe_v2",
      fetch: fetchMock,
    });
    expect(await client.transcribe(INPUT, signal())).toEqual({
      text: "",
      durationSeconds: null,
    });
    const form = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v2");
  });

  it.each([
    [429, "rate_limited"],
    [401, "upstream"],
    [422, "upstream"],
    [500, "upstream"],
  ])(
    "maps HTTP %i to %s without leaking the body or key",
    async (status, code) => {
      const error = await captureSpeechError(
        transcribe(respond({ detail: `bad key ${KEY}` }, status)),
      );
      expect(error.code).toBe(code);
      expect(String(error)).not.toContain(KEY);
      expect(error.cause).toBeUndefined();
    },
  );

  it("rejects bodies that do not match the schema", async () => {
    const html = vi.fn<typeof fetch>(async () => new Response("<html>"));
    for (const fetchMock of [respond({ text: 1 }), respond(null), html]) {
      expect((await captureSpeechError(transcribe(fetchMock))).code).toBe(
        "upstream",
      );
    }
  });
});

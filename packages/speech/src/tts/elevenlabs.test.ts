import { describe, expect, it, vi } from "vitest";
import { captureSpeechError, signal } from "../../test/helpers";
import { createElevenLabsTtsClient, DEFAULT_TTS_MODEL } from "./elevenlabs";

const KEY = "sk-unit-marker-0000000000000000";
const MP3 = Uint8Array.of(0x49, 0x44, 0x33);

const respond = (
  body: string | Uint8Array<ArrayBuffer> | null,
  status = 200,
  type = "audio/mpeg",
) =>
  vi.fn<typeof fetch>(
    async () =>
      new Response(body, { status, headers: { "content-type": type } }),
  );

const synthesize = (fetchMock: typeof fetch, abort = signal()) =>
  createElevenLabsTtsClient({
    apiKey: KEY,
    voiceId: "voice123",
    fetch: fetchMock,
  }).synthesize("안녕하세요", abort);

describe("elevenlabs TTS client", () => {
  it("posts the text to the voice URL and returns mp3 bytes", async () => {
    const fetchMock = respond(MP3);
    const abort = signal();
    expect(await synthesize(fetchMock, abort)).toEqual({
      audio: MP3,
      mimeType: "audio/mpeg",
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://api.elevenlabs.io/v1/text-to-speech/voice123?output_format=mp3_44100_128",
    );
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBe(abort);
    expect(new Headers(init?.headers).get("xi-api-key")).toBe(KEY);
    expect(JSON.parse(String(init?.body))).toEqual({
      text: "안녕하세요",
      model_id: DEFAULT_TTS_MODEL,
    });
  });

  it.each([
    [429, "rate_limited"],
    [401, "upstream"],
    [500, "upstream"],
  ])(
    "maps HTTP %i to %s without leaking the body or key",
    async (status, code) => {
      const error = await captureSpeechError(
        synthesize(respond(`bad key ${KEY}`, status, "application/json")),
      );
      expect(error.code).toBe(code);
      expect(String(error)).not.toContain(KEY);
    },
  );

  it("rejects an empty body and a non-audio body", async () => {
    for (const fetchMock of [
      respond(null),
      respond("{}", 200, "application/json"),
    ]) {
      expect((await captureSpeechError(synthesize(fetchMock))).code).toBe(
        "upstream",
      );
    }
  });
});

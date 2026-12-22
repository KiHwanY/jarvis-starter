import { afterEach, describe, expect, it, vi } from "vitest";
import { signal } from "../test/helpers";

const KEY = "sk-unit-0000000000000000";
const REAL = {
  STT_PROVIDER: "elevenlabs",
  TTS_PROVIDER: "elevenlabs",
  ELEVENLABS_API_KEY: KEY,
  STT_MODEL: "stt-model",
  TTS_MODEL: "tts-model",
  TTS_VOICE_ID: "voice123",
};

async function load(env: Record<string, string | undefined>) {
  vi.resetModules();
  vi.doMock("@jarvis/shared/env", () => ({ env }));
  return import("./speech-provider");
}

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.doUnmock("@jarvis/shared/env");
  vi.unstubAllGlobals();
});

describe("speech-provider", () => {
  it("chooses STT and TTS independently and reuses the client", async () => {
    const provider = await load({ ...REAL, TTS_PROVIDER: "fake" });
    expect(provider.getSttClient()?.name).toBe("elevenlabs");
    expect(provider.getTtsClient()?.name).toBe("fake");
    expect(provider.getSttClient()).toBe(provider.getSttClient());
    expect(
      (await load({ ...REAL, STT_PROVIDER: "fake" })).getSttClient()?.name,
    ).toBe("fake");
  });

  it("returns null when speech is off", async () => {
    const provider = await load({ STT_PROVIDER: "off", TTS_PROVIDER: "off" });
    expect(provider.getSttClient()).toBeNull();
    expect(provider.getTtsClient()).toBeNull();
  });

  it("passes the key and STT model from env", async () => {
    const fetchMock = stubFetch(Response.json({ text: "네" }));
    const provider = await load(REAL);
    await provider
      .getSttClient()
      ?.transcribe(
        { audio: Uint8Array.of(1), format: "webm", language: "ko" },
        signal(),
      );
    const init = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("xi-api-key")).toBe(KEY);
    const form = init?.body as FormData;
    expect(form.get("model_id")).toBe("stt-model");
  });

  it("passes the key, TTS model and voice id from env", async () => {
    const fetchMock = stubFetch(
      new Response("mp3", { headers: { "content-type": "audio/mpeg" } }),
    );
    const provider = await load(REAL);
    await provider.getTtsClient()?.synthesize("안녕", signal());
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/text-to-speech/voice123?");
    expect(new Headers(init?.headers).get("xi-api-key")).toBe(KEY);
    expect(JSON.parse(String(init?.body)).model_id).toBe("tts-model");
  });

  it("names only the missing key", async () => {
    const provider = await load({ ...REAL, TTS_VOICE_ID: undefined });
    expect(() => provider.getTtsClient()).toThrow("TTS_VOICE_ID is required");
  });
});

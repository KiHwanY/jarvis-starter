import {
  createFakeSttClient,
  createFakeTtsClient,
  MAX_SPEECH_CHARS,
  SpeechError,
  type SttClient,
  type SttResult,
  type TtsClient,
} from "@jarvis/speech";
import { describe, expect, it, vi } from "vitest";
import {
  MAX_AUDIO_BYTES,
  sttResponseSchema,
  VOICE_ERROR_MESSAGES,
} from "../lib/voice-types";
import { runStt, runTts, type VoiceDeps } from "./voice";

const NOW = new Date("2026-12-22T14:59:59Z");
const WEBM = [0x1a, 0x45, 0xdf, 0xa3];
const webm = (text = "") =>
  Uint8Array.of(...WEBM, ...new TextEncoder().encode(text));

function makeDeps(overrides: Partial<VoiceDeps> = {}) {
  const stt = createFakeSttClient();
  const tts = createFakeTtsClient();
  vi.spyOn(stt, "transcribe");
  vi.spyOn(tts, "synthesize");
  return {
    userId: "user-1",
    limits: { stt: { requests: 100, seconds: 1800 }, ttsChars: 10_000 },
    getSttClient: () => stt,
    getTtsClient: () => tts,
    reserveStt: vi.fn(async () => ({ ok: true })),
    addSttSeconds: vi.fn(async () => {}),
    reserveTtsChars: vi.fn(async () => ({ ok: true })),
    now: () => NOW,
    log: vi.fn<(line: string) => void>(),
    ...overrides,
  } satisfies VoiceDeps;
}

function post(
  body: BodyInit | null,
  type: string,
  signal: AbortSignal | null = null,
): Request {
  return new Request("http://localhost/api/voice", {
    method: "POST",
    headers: { "content-type": type },
    body,
    signal,
  });
}
const audio = (body: Uint8Array<ArrayBuffer> = webm(), type = "audio/webm") =>
  post(body, type);
const json = (body: unknown) => post(JSON.stringify(body), "application/json");

const sttReturning = (result: SttResult): SttClient => ({
  name: "stub",
  transcribe: async () => result,
});
const failing = (error: unknown) => ({
  getSttClient: (): SttClient => ({
    name: "stub",
    transcribe: () => Promise.reject(error),
  }),
  getTtsClient: (): TtsClient => ({
    name: "stub",
    synthesize: () => Promise.reject(error),
  }),
});
/** 신호가 끊길 때까지 끝나지 않는 공급자. 실제 어댑터처럼 aborted 로 실패한다. */
const hang = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new SpeechError("aborted")));
  });
const hanging = {
  getSttClient: (): SttClient => ({
    name: "stub",
    transcribe: (_input, signal) => hang(signal),
  }),
  getTtsClient: (): TtsClient => ({
    name: "stub",
    synthesize: (_text, signal) => hang(signal),
  }),
};

async function expectError(
  response: Response,
  status: number,
  error: keyof typeof VOICE_ERROR_MESSAGES,
) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    error,
    message: VOICE_ERROR_MESSAGES[error],
  });
}

const PROVIDER_FAILURES = [
  [new SpeechError("upstream"), 502, "upstream"],
  [new SpeechError("rate_limited"), 503, "rate_limited"],
  [new Error("secret sk-unit-marker"), 500, "internal"],
] as const;

describe("runStt", () => {
  it("transcribes and adds the seconds to the day of the reservation", async () => {
    const deps = makeDeps();
    const response = await runStt(
      audio(webm("FAKE_STT: 우유 사기 "), "audio/webm;codecs=opus"),
      deps,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(sttResponseSchema.parse(await response.json())).toEqual({
      text: "우유 사기",
    });
    expect(deps.reserveStt).toHaveBeenCalledWith(
      "user-1",
      { requests: 100, seconds: 1800 },
      NOW,
    );
    expect(deps.addSttSeconds).toHaveBeenCalledWith("user-1", 3, NOW);
  });

  it.each([
    [2.1, 3],
    [0, 0],
    [null, 60],
  ])("counts a duration of %s as %i seconds", async (durationSeconds, used) => {
    const deps = makeDeps({
      getSttClient: () => sttReturning({ text: "네", durationSeconds }),
    });
    await runStt(audio(), deps);
    expect(deps.addSttSeconds).toHaveBeenCalledWith("user-1", used, NOW);
  });

  it("returns 422 for blank speech but still counts the seconds", async () => {
    const deps = makeDeps();
    await expectError(
      await runStt(audio(webm("FAKE_STT:  ")), deps),
      422,
      "no_speech",
    );
    expect(deps.addSttSeconds).toHaveBeenCalledOnce();
  });

  it("cuts long transcripts to a sendable message", async () => {
    const deps = makeDeps({
      getSttClient: () =>
        sttReturning({ text: `가${"𠮷".repeat(3000)}`, durationSeconds: 1 }),
    });
    const { text } = await (await runStt(audio(), deps)).json();
    expect(text).toHaveLength(3999);
    expect(text).not.toMatch(/\p{Cs}/u);
  });

  it.each([
    ["other type", () => audio(webm(), "text/plain"), 415, "unsupported_media"],
    ["mismatch", () => audio(webm(), "audio/mp4"), 415, "unsupported_media"],
    ["empty body", () => audio(new Uint8Array()), 400, "invalid_request"],
    [
      "too large",
      () => audio(new Uint8Array(MAX_AUDIO_BYTES + 1)),
      413,
      "audio_too_large",
    ],
  ] as const)(
    "rejects %s before reserving",
    async (_name, request, status, error) => {
      const deps = makeDeps();
      await expectError(await runStt(request(), deps), status, error);
      expect(deps.reserveStt).not.toHaveBeenCalled();
      expect(deps.getSttClient()?.transcribe).not.toHaveBeenCalled();
    },
  );

  it("returns 429 without calling the provider when over the daily limit", async () => {
    const deps = makeDeps({ reserveStt: vi.fn(async () => ({ ok: false })) });
    await expectError(await runStt(audio(), deps), 429, "daily_limit_exceeded");
    expect(deps.getSttClient()?.transcribe).not.toHaveBeenCalled();
    expect(deps.addSttSeconds).not.toHaveBeenCalled();
  });

  it.each(PROVIDER_FAILURES)("maps %s to %i", async (error, status, code) => {
    const deps = makeDeps(failing(error));
    await expectError(await runStt(audio(), deps), status, code);
    expect(JSON.stringify(vi.mocked(deps.log).mock.calls)).not.toContain(
      "sk-unit-marker",
    );
  });

  it("returns 504 when the provider passes the deadline", async () => {
    const deps = makeDeps({ ...hanging, timeoutMs: 20 });
    await expectError(await runStt(audio(), deps), 504, "timeout");
    // 과금됐을 수 있으므로 녹음 상한만큼 센다.
    expect(deps.addSttSeconds).toHaveBeenCalledWith("user-1", 60, NOW);
  });

  it("returns 504 for a stalled upload without reserving", async () => {
    const deps = makeDeps({ timeoutMs: 20 });
    const init: RequestInit & { duplex: "half" } = {
      method: "POST",
      headers: { "content-type": "audio/webm" },
      body: new ReadableStream({ start: (c) => c.enqueue(webm()) }),
      duplex: "half",
    };
    const request = new Request("http://localhost/api/stt", init);
    await expectError(await runStt(request, deps), 504, "timeout");
    expect(deps.reserveStt).not.toHaveBeenCalled();
  });

  it("does not count seconds when the provider itself failed", async () => {
    const deps = makeDeps(failing(new SpeechError("upstream")));
    await runStt(audio(), deps);
    expect(deps.addSttSeconds).not.toHaveBeenCalled();
  });

  it("aborts the provider when the client disconnects", async () => {
    const controller = new AbortController();
    const seen: AbortSignal[] = [];
    const deps = makeDeps({
      getSttClient: () => ({
        name: "stub",
        transcribe: (_input, signal) => {
          seen.push(signal);
          const pending = hang(signal);
          controller.abort();
          return pending;
        },
      }),
    });
    const request = post(webm(), "audio/webm", controller.signal);
    expect((await runStt(request, deps)).status).toBe(502);
    expect(seen[0]?.aborted).toBe(true);
    expect(deps.addSttSeconds).toHaveBeenCalledWith("user-1", 60, NOW);
    expect(vi.mocked(deps.log).mock.calls[0]?.[0]).toContain("(aborted)");
  });

  it("never logs the transcript", async () => {
    const deps = makeDeps();
    await runStt(audio(webm("FAKE_STT:비밀 내용")), deps);
    expect(deps.log).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(deps.log).mock.calls)).not.toContain(
      "비밀",
    );
  });
});

describe("runTts", () => {
  it("reads the converted text and reserves its length", async () => {
    const synthesize = vi.fn(createFakeTtsClient().synthesize);
    const deps = makeDeps({
      getTtsClient: () => ({ name: "stub", synthesize }),
    });
    const response = await runTts(json({ text: "**안녕**하세요" }), deps);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("RIFF");
    expect(synthesize.mock.calls[0]?.[0]).toBe("안녕하세요");
    expect(deps.reserveTtsChars).toHaveBeenCalledWith("user-1", 5, 10_000, NOW);
  });

  it("caps what a client can make the provider read", async () => {
    const deps = makeDeps();
    await runTts(json({ text: "가".repeat(20_000) }), deps);
    expect(deps.reserveTtsChars).toHaveBeenCalledWith(
      "user-1",
      MAX_SPEECH_CHARS,
      10_000,
      NOW,
    );
  });

  it.each([
    ["not json", () => post("{", "application/json"), 400, "invalid_request"],
    ["empty text", () => json({ text: " " }), 400, "invalid_request"],
    ["nothing readable", () => json({ text: "---" }), 400, "invalid_request"],
    [
      "too long",
      () => json({ text: "x".repeat(20_001) }),
      400,
      "invalid_request",
    ],
    [
      "oversized body",
      () => json({ text: "가", pad: "x".repeat(200_000) }),
      400,
      "invalid_request",
    ],
    [
      "other type",
      () => post('{"text":"가"}', "text/plain"),
      415,
      "unsupported_media",
    ],
  ] as const)(
    "rejects %s before reserving",
    async (_name, request, status, error) => {
      const deps = makeDeps();
      await expectError(await runTts(request(), deps), status, error);
      expect(deps.reserveTtsChars).not.toHaveBeenCalled();
      expect(deps.getTtsClient()?.synthesize).not.toHaveBeenCalled();
    },
  );

  it("returns 429 without calling the provider when over the daily limit", async () => {
    const deps = makeDeps({
      reserveTtsChars: vi.fn(async () => ({ ok: false })),
    });
    await expectError(
      await runTts(json({ text: "가" }), deps),
      429,
      "daily_limit_exceeded",
    );
    expect(deps.getTtsClient()?.synthesize).not.toHaveBeenCalled();
  });

  it.each(PROVIDER_FAILURES)("maps %s to %i", async (error, status, code) => {
    const deps = makeDeps(failing(error));
    await expectError(await runTts(json({ text: "가" }), deps), status, code);
    expect(JSON.stringify(vi.mocked(deps.log).mock.calls)).not.toContain(
      "sk-unit-marker",
    );
  });

  it("returns 504 when the provider passes the deadline", async () => {
    const deps = makeDeps({ ...hanging, timeoutMs: 20 });
    await expectError(await runTts(json({ text: "가" }), deps), 504, "timeout");
  });
});

it("refuses before reading the body or counting usage when speech is off", async () => {
  const deps = makeDeps({ getSttClient: () => null, getTtsClient: () => null });
  await expectError(await runStt(audio(), deps), 503, "voice_disabled");
  await expectError(
    await runTts(json({ text: "안녕" }), deps),
    503,
    "voice_disabled",
  );
  expect(deps.reserveStt).not.toHaveBeenCalled();
  expect(deps.reserveTtsChars).not.toHaveBeenCalled();
});

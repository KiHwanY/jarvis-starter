import { describe, expect, it } from "vitest";
import { captureSpeechError, signal } from "../test/helpers";
import { createFakeSttClient, FAKE_STT_TEXT } from "./stt/fake";
import { createFakeTtsClient } from "./tts/fake";

const MAGIC = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3);
const withText = (text: string) =>
  Uint8Array.of(...MAGIC, ...new TextEncoder().encode(text));
const aborted = () => AbortSignal.abort();

describe("fake STT", () => {
  const run = (audio: Uint8Array<ArrayBuffer>, abort = signal()) =>
    createFakeSttClient().transcribe(
      { audio, format: "webm", language: "ko" },
      abort,
    );

  it("returns the fixed sentence, or whatever follows the marker", async () => {
    expect(await run(MAGIC)).toEqual({
      text: FAKE_STT_TEXT,
      durationSeconds: 3,
    });
    expect((await run(withText("FAKE_STT:우유 사기 메모해줘"))).text).toBe(
      "우유 사기 메모해줘",
    );
    expect((await run(withText("FAKE_STT:  "))).text).toBe("  ");
  });

  it("honours an aborted signal", async () => {
    expect((await captureSpeechError(run(MAGIC, aborted()))).code).toBe(
      "aborted",
    );
  });
});

describe("fake TTS", () => {
  it("creates a valid WAV whose length follows the text, within 0.5–3s", async () => {
    for (const [chars, seconds] of [
      [1, 0.5],
      [20, 1.2],
      [500, 3],
    ] as const) {
      const { audio, mimeType } = await createFakeTtsClient().synthesize(
        "가".repeat(chars),
        signal(),
      );
      const view = new DataView(audio.buffer);
      const ascii = (at: number) =>
        new TextDecoder().decode(audio.slice(at, at + 4));
      expect(mimeType).toBe("audio/wav");
      expect([ascii(0), ascii(8), ascii(36)]).toEqual(["RIFF", "WAVE", "data"]);
      expect(view.getUint32(4, true)).toBe(audio.length - 8);
      expect(view.getUint32(40, true) / view.getUint32(28, true)).toBe(seconds);
    }
  });

  it("honours an aborted signal", async () => {
    const error = await captureSpeechError(
      createFakeTtsClient().synthesize("가", aborted()),
    );
    expect(error.code).toBe("aborted");
  });
});

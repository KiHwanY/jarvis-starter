import { describe, expect, it } from "vitest";
import { matchesMagic, parseAudioFormat } from "./audio-format";

const WEBM = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3, 0x01);
const MP4 = Uint8Array.of(0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x69);
const OGG = new TextEncoder().encode("OggS....");

describe("parseAudioFormat", () => {
  it.each([
    ["audio/webm;codecs=opus", "webm"],
    ["audio/webm", "webm"],
    ["Audio/MP4 ; codecs=mp4a.40.2", "mp4"],
    ["audio/ogg;codecs=opus", "ogg"],
  ])("%s → %s", (type, format) => {
    expect(parseAudioFormat(type)).toBe(format);
  });

  it.each([null, "", "text/plain", "video/webm", "audio/wav", "audio/webmx"])(
    "rejects %s",
    (type) => {
      expect(parseAudioFormat(type)).toBeNull();
    },
  );
});

describe("matchesMagic", () => {
  it("accepts matching leading bytes", () => {
    expect(matchesMagic(WEBM, "webm")).toBe(true);
    expect(matchesMagic(MP4, "mp4")).toBe(true);
    expect(matchesMagic(OGG, "ogg")).toBe(true);
  });

  it("rejects a different format, short and empty input", () => {
    expect(matchesMagic(WEBM, "mp4")).toBe(false);
    expect(matchesMagic(MP4, "webm")).toBe(false);
    expect(matchesMagic(WEBM.slice(0, 3), "webm")).toBe(false);
    expect(matchesMagic(new Uint8Array(), "ogg")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { pickRecordingMimeType, voiceBlockOf } from "./recording-format";

const only = (type: string) => (candidate: string) => candidate === type;

describe("pickRecordingMimeType", () => {
  it("모두 지원하면 webm 을 고른다", () => {
    expect(pickRecordingMimeType(() => true)).toBe("audio/webm;codecs=opus");
  });

  it.each(["audio/mp4", "audio/ogg;codecs=opus"])(
    "%s 만 지원하면 그것을 고른다",
    (type) => {
      expect(pickRecordingMimeType(only(type))).toBe(type);
    },
  );

  it("지원하는 형식이 없으면 null", () => {
    expect(pickRecordingMimeType(() => false)).toBeNull();
  });
});

describe("voiceBlockOf", () => {
  const ok = {
    isSecureContext: true,
    hasMediaDevices: true,
    isTypeSupported: () => true,
  };

  it("쓸 수 있으면 null", () => {
    expect(voiceBlockOf(ok)).toBeNull();
  });

  it("HTTPS 가 아니면 mediaDevices 가 없어도 insecure", () => {
    expect(
      voiceBlockOf({ ...ok, isSecureContext: false, hasMediaDevices: false }),
    ).toBe("insecure");
  });

  it.each([
    ["mediaDevices 없음", { hasMediaDevices: false }],
    ["MediaRecorder 없음", { isTypeSupported: undefined }],
    ["지원 형식 없음", { isTypeSupported: () => false }],
  ])("%s 이면 unsupported", (_name, change) => {
    expect(voiceBlockOf({ ...ok, ...change })).toBe("unsupported");
  });
});

import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SPEAKER_IDLE, type SpeakerState } from "../lib/speaker";
import type { VoiceState } from "../lib/voice-machine";
import { Composer } from "./composer";
import { VoiceButton } from "./voice-button";
import { VoiceStatus } from "./voice-status";

const noop = () => {};
const RECORDING: VoiceState = {
  phase: "recording",
  pressedAt: null,
  startedAt: 0,
  endingSoon: false,
};

function status(
  state: VoiceState,
  stoppable = false,
  speaker: SpeakerState = SPEAKER_IDLE,
  block: null | "unsupported" = null,
): string {
  return renderToStaticMarkup(
    createElement(VoiceStatus, {
      state,
      block,
      speaker,
      stoppable,
      onCancel: noop,
      onStop: noop,
      onStopReading: noop,
    }),
  );
}

describe("VoiceStatus", () => {
  it.each([
    ["requesting", { phase: "requesting", pressedAt: null }],
    ["recording", RECORDING],
    ["transcribing", { phase: "transcribing" }],
  ] as [string, VoiceState][])("%s 이면 취소할 수 있다", (_name, state) => {
    expect(status(state)).toContain("취소</button>");
  });

  it("대기 중이면 버튼이 없고 안내 문구만 보인다", () => {
    expect(status({ phase: "idle", notice: null })).not.toContain("<button");
    expect(status({ phase: "idle", notice: "안내" })).toContain("안내");
  });

  it("답을 받는 중에는 취소 대신 중지가 나온다", () => {
    const html = status({ phase: "answering" }, true);
    expect(html).toContain("중지</button>");
    expect(html).not.toContain("취소");
  });

  it("읽는 중이면 마이크를 쓸 수 없는 브라우저에서도 읽기 중지가 나온다", () => {
    const idle: VoiceState = { phase: "idle", notice: null };
    const html = status(idle, false, { phase: "playing" }, "unsupported");
    expect(html).toContain("답을 읽고 있어요");
    expect(html).toContain("읽기 중지</button>");
    expect(status(idle, false, SPEAKER_IDLE, "unsupported")).toContain(
      "이 브라우저에서는",
    );
  });
});

describe("VoiceButton", () => {
  const button = (state: VoiceState, block: null | "unsupported" = null) =>
    renderToStaticMarkup(
      createElement(VoiceButton, {
        voice: { state, block, dispatch: noop, cancel: noop },
        pending: false,
        onPress: noop,
        onGesture: noop,
      }),
    );

  it("녹음 중이면 눌린 상태로 알린다", () => {
    expect(button(RECORDING)).toContain('aria-pressed="true"');
  });

  it("쓸 수 없는 브라우저면 비활성이다", () => {
    expect(button({ phase: "idle", notice: null }, "unsupported")).toContain(
      'disabled=""',
    );
  });
});

describe("Composer", () => {
  const composer = (busy: boolean, voiceButton: string | false) =>
    renderToStaticMarkup(
      createElement(Composer, {
        inputRef: createRef<HTMLTextAreaElement>(),
        draft: "쓰던 글",
        onDraft: noop,
        pending: false,
        busy,
        onSend: noop,
        voiceButton,
      }),
    );

  it("음성을 처리하는 동안 글은 쓸 수 있지만 보내지는 못한다", () => {
    const html = composer(true, "마이크");
    expect(html).toMatch(/<button type="submit"[^>]*disabled=""/);
    expect(html).not.toMatch(/<textarea[^>]*disabled=""/);
    expect(composer(false, "마이크")).not.toContain('disabled=""');
  });

  it("음성을 껐으면 녹음 안내가 없다", () => {
    expect(composer(false, "마이크")).toContain("녹음은 음성 인식 서비스로");
    expect(composer(false, false)).not.toContain("녹음은");
  });
});

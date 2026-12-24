import { describe, expect, it } from "vitest";
import {
  DISCARDED_NOTICE,
  IDLE,
  PRESS_AGAIN_NOTICE,
  type VoiceEvent,
  type VoiceState,
  voiceReducer,
} from "./voice-machine";

const run = (events: VoiceEvent[], from: VoiceState = IDLE) =>
  events.reduce(voiceReducer, from);

const press = (at: number): VoiceEvent => ({ type: "press", at });
const release = (at: number): VoiceEvent => ({ type: "release", at });
const started = (at: number): VoiceEvent => ({ type: "started", at });

const HOLDING = run([press(0), started(50)]);
const LOCKED = run([press(0), started(50), release(100)]);

describe("voiceReducer", () => {
  it("300ms 이상 누르다 떼면 전송 단계로 간다", () => {
    expect(HOLDING.phase).toBe("recording");
    expect(run([release(300)], HOLDING).phase).toBe("transcribing");
  });

  it("300ms 미만이면 녹음이 고정되고 다시 누르면 끝난다", () => {
    expect(LOCKED).toMatchObject({ phase: "recording", pressedAt: null });
    expect(run([release(5000)], LOCKED)).toBe(LOCKED);
    expect(run([press(5000)], LOCKED).phase).toBe("transcribing");
  });

  it("권한을 받기 전에 짧게 눌렀다 떼도 고정 모드로 녹음한다", () => {
    expect(run([press(0), release(100), started(900)])).toMatchObject({
      phase: "recording",
      pressedAt: null,
      startedAt: 900,
    });
  });

  it("권한을 기다리며 오래 누르다 떼면 녹음하지 않고 다시 누르라고 안내한다", () => {
    const state = run([press(0), release(300)]);
    expect(state).toEqual({ phase: "idle", notice: PRESS_AGAIN_NOTICE });
    expect(run([started(400)], state)).toBe(state); // 늦게 온 허락은 무시
  });

  it("누르고 있을 때만 누름을 잃으면 버린다", () => {
    expect(run([{ type: "pressLost" }], HOLDING)).toEqual({
      phase: "idle",
      notice: DISCARDED_NOTICE,
    });
    expect(run([{ type: "pressLost" }], LOCKED)).toBe(LOCKED);
    expect(run([press(0), { type: "pressLost" }]).phase).toBe("idle");
  });

  it("탭이 숨겨지면 녹음은 버리고, 이미 보낸 것은 계속한다", () => {
    expect(run([{ type: "hidden" }], LOCKED).phase).toBe("idle");
    expect(run([press(0), { type: "hidden" }]).phase).toBe("idle");
    expect(run([{ type: "hidden" }], { phase: "transcribing" }).phase).toBe(
      "transcribing",
    );
  });

  it("상한에 가까워지면 알리고, 닿으면 전송한다", () => {
    const soon = run([{ type: "endingSoon" }], LOCKED);
    expect(soon).toMatchObject({ phase: "recording", endingSoon: true });
    expect(run([{ type: "finish" }], soon).phase).toBe("transcribing");
  });

  it("인식이 끝나면 답을 기다리고, 답이 끝나면 대기로 돌아간다", () => {
    const answering = run([{ type: "transcribed" }], { phase: "transcribing" });
    expect(answering.phase).toBe("answering");
    expect(run([{ type: "settled" }], answering)).toEqual(IDLE);
  });

  it.each([
    ["권한 확인", run([press(0)])],
    ["녹음", HOLDING],
    ["인식", { phase: "transcribing" }],
    ["답변", { phase: "answering" }],
  ] as [string, VoiceState][])(
    "%s 중에 취소하거나 실패하면 대기로 간다",
    (_name, state) => {
      expect(run([{ type: "cancel" }], state)).toEqual(IDLE);
      expect(run([{ type: "fail", notice: "x" }], state)).toEqual({
        phase: "idle",
        notice: "x",
      });
    },
  );

  it("인식·답변 중에는 버튼을 눌러도 바뀌지 않는다", () => {
    for (const phase of ["transcribing", "answering"] as const) {
      expect(run([press(0), release(500)], { phase }).phase).toBe(phase);
    }
  });
});

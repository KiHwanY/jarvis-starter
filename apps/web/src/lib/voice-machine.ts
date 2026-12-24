import { HOLD_THRESHOLD_MS } from "./voice-types";

/**
 * 말하기 버튼의 상태. pressedAt 은 버튼을 누르고 있는 동안의 누른 시각(ms)이고, 손을 뗐으면 null 이다.
 * 녹음 중에 null 이면 고정 모드다. 다시 누르면 끝난다(Q4).
 */
export type VoiceState =
  | { phase: "idle"; notice: string | null }
  | { phase: "requesting"; pressedAt: number | null }
  | {
      phase: "recording";
      pressedAt: number | null;
      startedAt: number;
      endingSoon: boolean;
    }
  | { phase: "transcribing" }
  | { phase: "answering" };

export type VoiceEvent =
  | { type: "press"; at: number }
  | { type: "release"; at: number }
  /** 손을 뗀 것이 아닌데 누름이 끊김(pointercancel, 초점 잃음). */
  | { type: "pressLost" }
  /** 탭이 숨겨짐. */
  | { type: "hidden" }
  /** 마이크를 받아 녹음을 시작함. */
  | { type: "started"; at: number }
  | { type: "endingSoon" }
  /** 녹음 상한에 닿음. 여기까지 녹음한 것을 보낸다. */
  | { type: "finish" }
  | { type: "transcribed" }
  | { type: "settled" }
  | { type: "cancel" }
  | { type: "fail"; notice: string };

export const IDLE: VoiceState = { phase: "idle", notice: null };

export const PRESS_AGAIN_NOTICE = "권한을 허용했으면 다시 눌러 주세요.";
export const DISCARDED_NOTICE = "녹음을 취소했어요. 다시 눌러 말해 주세요.";

function idle(notice: string | null): VoiceState {
  return { phase: "idle", notice };
}

export function voiceReducer(state: VoiceState, event: VoiceEvent): VoiceState {
  if (event.type === "cancel") return IDLE;
  if (event.type === "fail")
    return state.phase === "idle" ? state : idle(event.notice);

  switch (state.phase) {
    case "idle":
      return event.type === "press"
        ? { phase: "requesting", pressedAt: event.at }
        : state;

    case "requesting":
      switch (event.type) {
        case "release":
          if (state.pressedAt === null) return state;
          // 권한 창에 답하느라 손을 뗀 것일 수 있다. 말할 준비가 안 됐으므로 녹음하지 않는다.
          return event.at - state.pressedAt < HOLD_THRESHOLD_MS
            ? { ...state, pressedAt: null }
            : idle(PRESS_AGAIN_NOTICE);
        case "pressLost":
          return state.pressedAt === null ? state : idle(PRESS_AGAIN_NOTICE);
        case "hidden":
          return idle(PRESS_AGAIN_NOTICE);
        case "started":
          return {
            phase: "recording",
            pressedAt: state.pressedAt,
            startedAt: event.at,
            endingSoon: false,
          };
        default:
          return state;
      }

    case "recording":
      switch (event.type) {
        case "press":
          return state.pressedAt === null ? { phase: "transcribing" } : state;
        case "release":
          if (state.pressedAt === null) return state;
          return event.at - state.pressedAt < HOLD_THRESHOLD_MS
            ? { ...state, pressedAt: null }
            : { phase: "transcribing" };
        case "pressLost":
          return state.pressedAt === null ? state : idle(DISCARDED_NOTICE);
        case "hidden":
          return idle(DISCARDED_NOTICE);
        case "endingSoon":
          return { ...state, endingSoon: true };
        case "finish":
          return { phase: "transcribing" };
        default:
          return state;
      }

    case "transcribing":
      return event.type === "transcribed" ? { phase: "answering" } : state;

    case "answering":
      return event.type === "settled" ? IDLE : state;
  }
}

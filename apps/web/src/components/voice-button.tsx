"use client";

import type { KeyboardEvent, PointerEvent, Ref } from "react";
import type { Voice } from "./use-voice";
import styles from "./voice-button.module.css";

/** 녹음이 어디로 가는지 알리는 문구(composer)의 id. */
export const VOICE_PRIVACY_ID = "voice-privacy";

const isPressKey = (event: KeyboardEvent) =>
  event.key === " " || event.key === "Enter";

interface VoiceButtonProps {
  ref?: Ref<HTMLButtonElement>;
  voice: Voice;
  /** 답을 만드는 중. 새로 녹음하지 못한다. */
  pending: boolean;
  /** 새로 말하기 시작할 때. 읽고 있던 답을 멈춘다. */
  onPress: () => void;
  /** 누르거나 뗀 순간(사용자 동작 안). 소리 재생의 잠금을 푼다. */
  onGesture: () => void;
}

/** 누르고 말하기 버튼. 짧게 누르면 녹음이 고정되고 다시 누르면 끝난다(Q4). */
export function VoiceButton({
  ref,
  voice,
  pending,
  onPress,
  onGesture,
}: VoiceButtonProps) {
  const { phase } = voice.state;
  const recording = phase === "recording";
  const busy = pending || phase === "transcribing" || phase === "answering";

  const press = () => {
    if (busy) return;
    onPress();
    onGesture();
    voice.dispatch({ type: "press", at: performance.now() });
  };
  const release = () => {
    onGesture(); // 터치는 누를 때가 아니라 뗄 때 사용자 동작으로 인정된다.
    voice.dispatch({ type: "release", at: performance.now() });
  };
  const lose = () => voice.dispatch({ type: "pressLost" });

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    press();
    // 손가락이 버튼 밖으로 밀려도 뗀 것을 알 수 있게 한다.
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  return (
    <button
      ref={ref}
      type="button"
      className={styles.button}
      data-phase={phase}
      // 처리 중에는 초점을 잃지 않도록 disabled 대신 aria-disabled 를 쓴다.
      disabled={voice.block !== null}
      aria-disabled={busy || phase === "requesting"}
      aria-pressed={recording}
      aria-label="누르고 말하기"
      aria-describedby={VOICE_PRIVACY_ID}
      onPointerDown={onPointerDown}
      onPointerUp={(event) => {
        if (event.isPrimary) release();
      }}
      onPointerCancel={lose}
      onBlur={lose}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!isPressKey(event)) return;
        event.preventDefault();
        if (!event.repeat) press();
      }}
      onKeyUp={(event) => {
        if (!isPressKey(event)) return;
        event.preventDefault();
        release();
      }}
      onClick={(event) => {
        // 스크린리더는 누름 없이 클릭만 보낸다(detail 0). 짧게 누른 것으로 본다.
        if (event.detail !== 0) return;
        press();
        release();
      }}
    >
      <svg
        className={styles.icon}
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="15" y="6" width="10" height="17" rx="5" />
        <path d="M10 18v2a10 10 0 0 0 20 0v-2M20 30v5M14 35h12" />
      </svg>
      <span aria-hidden="true">{recording ? "듣는 중" : "말하기"}</span>
    </button>
  );
}

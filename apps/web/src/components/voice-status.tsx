"use client";

import { useEffect, useState } from "react";
import type { VoiceBlock } from "../lib/recording-format";
import type { SpeakerState } from "../lib/speaker";
import type { VoiceState } from "../lib/voice-machine";
import { isCancellable } from "./use-voice";
import styles from "./voice-status.module.css";

const BLOCK_NOTICES: Record<VoiceBlock, string> = {
  insecure: "보안 연결(HTTPS)에서만 마이크를 쓸 수 있어요.",
  unsupported:
    "이 브라우저에서는 음성 입력을 쓸 수 없어요. 글로 입력해 주세요.",
};

function voiceText(state: VoiceState): string | null {
  switch (state.phase) {
    case "idle":
      return state.notice;
    case "requesting":
      return "마이크 권한을 확인하고 있어요";
    case "recording":
      if (state.endingSoon) return "10초 뒤 자동으로 끝나요";
      return state.pressedAt === null
        ? "듣고 있어요. 다시 누르면 보내요"
        : "듣고 있어요. 손을 떼면 보내요";
    case "transcribing":
      return "음성을 글로 바꾸고 있어요";
    case "answering":
      return null; // 답을 만드는 중이라는 표시는 화면 위쪽에 있다.
  }
}

/** 녹음한 시간. 매초 낭독하지 않도록 스크린리더에는 숨긴다. */
function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className={styles.elapsed} aria-hidden="true">
      {Math.floor((now - startedAt) / 1000)}초
    </span>
  );
}

interface VoiceStatusProps {
  state: VoiceState;
  block: VoiceBlock | null | undefined;
  speaker: SpeakerState;
  /** 답을 받는 중이라 멈출 수 있는지. 글로 보낸 턴도 멈출 수 있다. */
  stoppable: boolean;
  /** byKeyboard: 키보드나 스크린리더로 눌렀다. 버튼이 사라지므로 초점을 옮겨야 한다. */
  onCancel: (byKeyboard: boolean) => void;
  onStop: (byKeyboard: boolean) => void;
  onStopReading: (byKeyboard: boolean) => void;
}

/** 입력창 위의 음성 상태·오류 문구와 취소·중지 버튼. */
export function VoiceStatus({
  state,
  block,
  speaker,
  stoppable,
  onCancel,
  onStop,
  onStopReading,
}: VoiceStatusProps) {
  const reading = speaker.phase !== "idle";
  const text =
    voiceText(state) ??
    (reading ? "답을 읽고 있어요" : speaker.notice) ??
    (block ? BLOCK_NOTICES[block] : null);
  return (
    <div className={styles.row}>
      {/* 문구가 바뀔 때 낭독되도록 비어 있어도 그대로 둔다. */}
      <span role="status">{text}</span>
      {state.phase === "recording" && <Elapsed startedAt={state.startedAt} />}
      {isCancellable(state) && (
        <button
          type="button"
          className={styles.button}
          onClick={(event) => onCancel(event.detail === 0)}
        >
          취소
        </button>
      )}
      {stoppable && (
        <button
          type="button"
          className={styles.button}
          onClick={(event) => onStop(event.detail === 0)}
        >
          중지
        </button>
      )}
      {reading && (
        <button
          type="button"
          className={styles.button}
          onClick={(event) => onStopReading(event.detail === 0)}
        >
          읽기 중지
        </button>
      )}
    </div>
  );
}

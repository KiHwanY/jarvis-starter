"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  pickRecordingMimeType,
  type VoiceBlock,
  voiceBlockOf,
} from "../lib/recording-format";
import { IDLE, type VoiceEvent, type VoiceState } from "../lib/voice-machine";
import { VoiceSession } from "../lib/voice-session";

/** 말소리에 충분한 음질. 60초를 녹음해도 업로드 상한(2 MiB)보다 훨씬 작다. */
const AUDIO_BITS_PER_SECOND = 32_000;

export interface Voice {
  state: VoiceState;
  /** 녹음할 수 없는 이유. undefined 면 아직 모른다(서버에서 그릴 때). */
  block: VoiceBlock | null | undefined;
  dispatch: (event: VoiceEvent) => void;
  cancel: () => void;
}

function currentBlock(): VoiceBlock | null {
  return voiceBlockOf({
    isSecureContext: window.isSecureContext,
    hasMediaDevices: navigator.mediaDevices !== undefined,
    isTypeSupported:
      typeof MediaRecorder === "undefined"
        ? undefined
        : (type) => MediaRecorder.isTypeSupported(type),
  });
}

const subscribeNever = () => () => {};

/** 말하기 버튼의 상태와 녹음. 인식한 글은 onTranscript 로 넘긴다. */
export function useVoice(onTranscript: (text: string) => Promise<void>): Voice {
  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  });

  const [session] = useState(
    () =>
      new VoiceSession({
        openMicrophone: () =>
          navigator.mediaDevices.getUserMedia({ audio: true }),
        createRecorder: (stream) => {
          const mimeType = pickRecordingMimeType((type) =>
            MediaRecorder.isTypeSupported(type),
          );
          return new MediaRecorder(stream, {
            audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
            ...(mimeType === null ? {} : { mimeType }),
          });
        },
        fetch: (url, init) => fetch(url, init),
        now: () => performance.now(),
        sendTranscript: (text) => onTranscriptRef.current(text),
      }),
  );
  const state = useSyncExternalStore(
    session.subscribe,
    session.getState,
    () => IDLE,
  );
  const block = useSyncExternalStore(
    subscribeNever,
    currentBlock,
    () => undefined,
  );

  // 화면을 떠나거나 탭이 숨겨지면 녹음을 버리고 마이크를 끈다.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) session.dispatch({ type: "hidden" });
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      session.dispatch({ type: "cancel" });
    };
  }, [session]);

  // Esc 는 음성을 처리하는 동안에만 듣는다. 한글을 조합하는 중이면 조합 취소로 둔다.
  const cancellable = isCancellable(state);
  useEffect(() => {
    if (!cancellable) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing)
        session.dispatch({ type: "cancel" });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [session, cancellable]);

  return {
    state,
    block,
    dispatch: session.dispatch,
    cancel: () => session.dispatch({ type: "cancel" }),
  };
}

/** 답변 중에는 음성이 아니라 "중지"로 답을 멈춘다. */
export function isCancellable(state: VoiceState): boolean {
  return state.phase !== "idle" && state.phase !== "answering";
}

"use client";

import { useEffect, useSyncExternalStore } from "react";
import { SPEAKER_IDLE, Speaker, type SpeakerState } from "../lib/speaker";

const speaker = new Speaker({
  createAudio: () => new Audio(),
  fetch: (url, init) => fetch(url, init),
  createUrl: (blob) => URL.createObjectURL(blob),
  revokeUrl: (url) => URL.revokeObjectURL(url),
});

/** 답 읽기의 상태와 조작. 재생기는 화면이 새로 만들어져도 이어진다. */
export function useSpeaker(conversationId: string | undefined): {
  state: SpeakerState;
  speaker: Speaker;
} {
  const state = useSyncExternalStore(
    speaker.subscribe,
    speaker.getState,
    () => SPEAKER_IDLE,
  );
  useEffect(() => speaker.attach(conversationId), [conversationId]);

  const active = state.phase !== "idle";
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) speaker.stop();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active]);

  return { state, speaker };
}

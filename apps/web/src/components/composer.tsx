"use client";

import type { FormEvent, ReactNode, RefObject } from "react";
import styles from "./composer.module.css";
import { VOICE_PRIVACY_ID } from "./voice-button";

const MAX_LENGTH = 4000;

interface ComposerProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  /** 입력창에 쓰고 있는 글. */
  draft: string;
  onDraft: (text: string) => void;
  pending: boolean;
  /** 음성을 처리하는 중. 글은 쓸 수 있지만 보내지는 못한다(답 두 개가 겹치지 않게). */
  busy: boolean;
  onSend: (message: string) => void;
  /** 말하기 버튼. 음성을 껐으면 false. */
  voiceButton: ReactNode;
}

/** 메시지 입력창과 보내기 버튼. */
export function Composer({
  inputRef,
  draft,
  onDraft,
  pending,
  busy,
  onSend,
  voiceButton,
}: ComposerProps) {
  const empty = draft.trim() === "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (empty || pending || busy) return;
    onDraft("");
    onSend(draft.trim());
  }

  return (
    <div className={styles.dock} data-pending={pending}>
      <form className={styles.form} onSubmit={submit}>
        <span className={styles.prompt} aria-hidden="true" />
        <textarea
          ref={inputRef}
          className={styles.input}
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="메시지를 입력하세요"
          maxLength={MAX_LENGTH}
          rows={2}
          enterKeyHint="send"
          disabled={pending}
          aria-label="메시지"
          aria-describedby="composer-hint"
        />
        {voiceButton}
        <button
          type="submit"
          className={styles.send}
          disabled={pending || busy || empty}
        >
          <svg
            className={styles.icon}
            viewBox="0 0 40 40"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <circle
              className={styles.orbit}
              cx="20"
              cy="20"
              r="17"
              pathLength="100"
              strokeDasharray="22 6 10 6 40 16"
            />
            <path d="M20 28V13M13.5 19 20 12.5 26.5 19" />
          </svg>
          {pending ? "응답 중…" : "보내기"}
        </button>
      </form>
      <div className={styles.footer}>
        <span>
          <span id="composer-hint">Enter 보내기 · Shift+Enter 줄바꿈</span>
          {voiceButton !== false && (
            <span id={VOICE_PRIVACY_ID} className={styles.privacy}>
              녹음은 음성 인식 서비스로 전송되고 Jarvis 에는 저장되지 않아요.
            </span>
          )}
        </span>
        <span className={styles.count} aria-hidden="true">
          {draft.length} / {MAX_LENGTH}
        </span>
      </div>
    </div>
  );
}

"use client";

import { type FormEvent, useState } from "react";
import styles from "./composer.module.css";

const MAX_LENGTH = 4000;

interface ComposerProps {
  pending: boolean;
  onSend: (message: string) => void;
}

/** 메시지 입력창과 보내기 버튼. */
export function Composer({ pending, onSend }: ComposerProps) {
  const [input, setInput] = useState("");
  const empty = input.trim() === "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (empty || pending) return;
    setInput("");
    onSend(input.trim());
  }

  return (
    <div className={styles.dock} data-pending={pending}>
      <form className={styles.form} onSubmit={submit}>
        <span className={styles.prompt} aria-hidden="true" />
        <textarea
          className={styles.input}
          value={input}
          onChange={(e) => setInput(e.target.value)}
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
        <button
          type="submit"
          className={styles.send}
          disabled={pending || empty}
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
        <span id="composer-hint">Enter 보내기 · Shift+Enter 줄바꿈</span>
        <span className={styles.count} aria-hidden="true">
          {input.length} / {MAX_LENGTH}
        </span>
      </div>
    </div>
  );
}

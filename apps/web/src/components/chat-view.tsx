"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { ChatViewMessage } from "../lib/chat-messages";
import styles from "./chat-view.module.css";
import { ConfirmCard } from "./confirm-card";
import { ToolChip } from "./tool-chip";
import { useChat } from "./use-chat";

interface ChatViewProps {
  conversationId?: string;
  initialMessages: ChatViewMessage[];
}

export function ChatView({ conversationId, initialMessages }: ChatViewProps) {
  const router = useRouter();
  const { messages, pending, error, send } = useChat({
    conversationId,
    initialMessages,
  });
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    // 새 메시지·delta 가 올 때마다 맨 아래로 스크롤한다.
    if (messages.length > 0)
      bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = input.trim();
    if (message === "" || pending) return;
    setInput("");
    void send(message);
  }

  return (
    <div className={styles.view}>
      <ol className={styles.messages} aria-busy={pending}>
        {messages.length === 0 && (
          <li className={styles.empty}>무엇을 도와드릴까요?</li>
        )}
        {messages.map((m) => (
          <li
            key={m.id}
            className={m.role === "user" ? styles.user : styles.assistant}
          >
            {m.tools !== undefined && m.tools.length > 0 && (
              <div className={styles.tools}>
                {m.tools.map((t) => (
                  <ToolChip key={t.id} tool={t} />
                ))}
              </div>
            )}
            {/* LLM 출력은 텍스트 노드로만 렌더링한다(HTML 미해석). */}
            {m.content === "" && pending ? "…" : m.content}
            {m.actions?.map((a) => (
              // 처리한 뒤 이전 화면 캐시(다른 대화에 갔다가 돌아올 때)도 새 상태로 바꾼다.
              <ConfirmCard
                key={a.id}
                action={a}
                onResolved={() => router.refresh()}
              />
            ))}
          </li>
        ))}
        <li ref={bottomRef} aria-hidden="true" />
      </ol>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <form className={styles.form} onSubmit={submit}>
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
          placeholder="메시지를 입력하세요 (Shift+Enter 줄바꿈)"
          maxLength={4000}
          rows={2}
          disabled={pending}
          aria-label="메시지"
        />
        <button
          type="submit"
          className={styles.send}
          disabled={pending || input.trim() === ""}
        >
          {pending ? "응답 중…" : "보내기"}
        </button>
      </form>
    </div>
  );
}

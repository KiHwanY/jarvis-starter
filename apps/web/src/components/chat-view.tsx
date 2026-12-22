"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { ChatViewMessage } from "../lib/chat-messages";
import { ArcReactor } from "./arc-reactor";
import styles from "./chat-view.module.css";
import { Composer } from "./composer";
import { ConfirmCard } from "./confirm-card";
import { HoloOrb } from "./holo-orb";
import { HudClock } from "./hud-clock";
import { HudHalo } from "./hud-halo";
import { ToolChip } from "./tool-chip";
import { isLocalId, useChat } from "./use-chat";
import { useStickToBottom } from "./use-stick-to-bottom";

/** 답을 만드는 동안 움직이는 막대(장식). */
const WAVE_BARS = Array.from({ length: 14 }, (_, i) => i);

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
  const bottomRef = useRef<HTMLLIElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  useStickToBottom(listRef);

  useEffect(() => {
    // 새 메시지·delta 가 올 때마다 맨 아래로 스크롤한다.
    if (messages.length > 0)
      bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  return (
    <div className={styles.view}>
      {messages.length > 0 && <HoloOrb variant="ambient" active={pending} />}
      <header className={styles.header}>
        {messages.length > 0 && <ArcReactor size="small" active={pending} />}
        {pending && <span className={styles.burst} aria-hidden="true" />}
        <span className={styles.state} data-active={pending}>
          {pending ? "답변을 만드는 중" : "대기 중"}
        </span>
        <span className={styles.wave} data-active={pending} aria-hidden="true">
          {WAVE_BARS.map((bar) => (
            <i key={bar} style={{ animationDelay: `${bar * -0.17}s` }} />
          ))}
        </span>
        <HudClock />
      </header>
      <ol ref={listRef} className={styles.messages} aria-busy={pending}>
        {messages.length === 0 && (
          <li className={styles.empty}>
            <HudHalo>
              <HoloOrb variant="stage" />
            </HudHalo>
            <span className={styles.greeting}>무엇을 도와드릴까요?</span>
          </li>
        )}
        {messages.map((m, i) => (
          <li
            key={m.id}
            className={m.role === "user" ? styles.user : styles.assistant}
            data-new={isLocalId(m.id)}
            data-streaming={
              pending && m.role === "assistant" && i === messages.length - 1
            }
          >
            {m.tools !== undefined && m.tools.length > 0 && (
              <div className={styles.tools}>
                {m.tools.map((t) => (
                  <ToolChip
                    key={t.id}
                    tool={t}
                    answering={pending && i === messages.length - 1}
                  />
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
      <Composer pending={pending} onSend={(message) => void send(message)} />
    </div>
  );
}

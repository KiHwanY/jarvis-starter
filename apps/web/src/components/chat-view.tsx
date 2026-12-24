"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ChatViewMessage } from "../lib/chat-messages";
import { clearDraft, draftFor, handOffDraft } from "../lib/draft-handoff";
import { ArcReactor } from "./arc-reactor";
import styles from "./chat-view.module.css";
import { Composer } from "./composer";
import { ConfirmCard } from "./confirm-card";
import { HoloOrb } from "./holo-orb";
import { HudClock } from "./hud-clock";
import { HudHalo } from "./hud-halo";
import { ToolChip } from "./tool-chip";
import { isLocalId, useChat } from "./use-chat";
import { useSpeaker } from "./use-speaker";
import { useStickToBottom } from "./use-stick-to-bottom";
import { useVoice } from "./use-voice";
import { VoiceButton } from "./voice-button";
import { VoiceStatus } from "./voice-status";

/** 답을 만드는 동안 움직이는 막대(장식). */
const WAVE_BARS = Array.from({ length: 14 }, (_, i) => i);

interface ChatViewProps {
  conversationId?: string;
  initialMessages: ChatViewMessage[];
  /** 서버 설정에서 음성 인식을 껐으면 false. 말하기 버튼을 두지 않는다. */
  voiceEnabled: boolean;
  /** 음성 합성을 껐으면 false. 답을 읽지 않고 "듣기"도 두지 않는다. */
  speechEnabled: boolean;
}

export function ChatView({
  conversationId,
  initialMessages,
  voiceEnabled,
  speechEnabled,
}: ChatViewProps) {
  const router = useRouter();
  const {
    messages,
    pending,
    stoppable,
    error,
    send,
    stop,
    currentConversationId,
  } = useChat({ conversationId, initialMessages });
  const [draft, setDraft] = useState(() => draftFor(conversationId));
  useEffect(clearDraft, []);
  const { state: speakerState, speaker } = useSpeaker(conversationId);
  const voice = useVoice(async (text) => {
    const unsent = draft; // 답을 받는 동안에는 입력창이 잠겨 바뀌지 않는다.
    const answer = await send(text, "voice");
    // 실패한 턴에서는 화면이 그대로라 넘길 것이 없다.
    if (answer === null) return;
    if (conversationId === undefined)
      handOffDraft(currentConversationId(), unsent);
    // 음성으로 물은 답만 스스로 읽는다(Q5).
    if (speechEnabled && answer.trim() !== "")
      void speaker.speak(answer, currentConversationId());
  });
  const micRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const focusInputRef = useRef(false);
  useEffect(() => {
    // 키보드로 "중지"를 누르면 그 버튼이 사라지므로, 입력창이 풀릴 때 초점을 옮긴다.
    if (pending || !focusInputRef.current) return;
    focusInputRef.current = false;
    inputRef.current?.focus();
  }, [pending]);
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
            <span className={styles.content}>
              {m.content === "" && pending ? "…" : m.content}
            </span>
            {m.actions?.map((a) => (
              // 처리한 뒤 이전 화면 캐시(다른 대화에 갔다가 돌아올 때)도 새 상태로 바꾼다.
              <ConfirmCard
                key={a.id}
                action={a}
                onResolved={() => router.refresh()}
              />
            ))}
            {speechEnabled &&
              m.role === "assistant" &&
              m.content.trim() !== "" && (
                <button
                  type="button"
                  className={styles.listen}
                  // 답이 끝날 때 화면이 밀리지 않게 자리는 미리 잡아 둔다.
                  data-waiting={pending && i === messages.length - 1}
                  aria-label="듣기 (AI 음성)"
                  title="AI 음성으로 읽어 드려요"
                  disabled={voice.state.phase !== "idle"}
                  onClick={() => {
                    voice.cancel(); // 지난 안내 문구를 지운다.
                    speaker.unlock();
                    void speaker.speak(m.content, currentConversationId());
                  }}
                >
                  듣기
                </button>
              )}
          </li>
        ))}
        <li ref={bottomRef} aria-hidden="true" />
      </ol>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <VoiceStatus
        state={voice.state}
        block={voiceEnabled ? voice.block : null}
        speaker={speakerState}
        stoppable={stoppable}
        onCancel={(byKeyboard) => {
          voice.cancel();
          if (byKeyboard) micRef.current?.focus();
        }}
        onStop={(byKeyboard) => {
          focusInputRef.current = byKeyboard;
          stop();
        }}
        onStopReading={(byKeyboard) => {
          speaker.stop();
          if (byKeyboard) inputRef.current?.focus();
        }}
      />
      <Composer
        pending={pending}
        inputRef={inputRef}
        draft={draft}
        onDraft={setDraft}
        busy={voice.state.phase !== "idle"}
        onSend={(message) => {
          voice.cancel(); // 지난 안내 문구를 지운다.
          clearDraft();
          speaker.stop();
          void send(message);
        }}
        voiceButton={
          voiceEnabled && (
            <VoiceButton
              ref={micRef}
              voice={voice}
              pending={pending}
              onPress={() => speaker.stop()}
              onGesture={() => {
                if (speechEnabled) speaker.unlock();
              }}
            />
          )
        }
      />
    </div>
  );
}

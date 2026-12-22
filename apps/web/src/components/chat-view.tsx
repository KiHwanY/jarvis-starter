"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { createNdjsonParser } from "../lib/ndjson";
import styles from "./chat-view.module.css";
import { ToolChip, type ToolChipData } from "./tool-chip";

export interface ChatViewMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** assistant 답에 쓰인 툴 실행 표시(답 위에 칩으로). */
  tools?: ToolChipData[];
}

interface ChatViewProps {
  conversationId?: string;
  initialMessages: ChatViewMessage[];
}

/** 서버 JSON 오류 본문(외부 입력)에서 사용자용 문구만 받는다. */
const errorBodySchema = z.object({ message: z.string() });

const GENERIC_ERROR = "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";

let localId = 0;
function nextId(): string {
  localId += 1;
  return `local-${localId}`;
}

/** 서버 오류 응답(JSON)에서 사용자에게 보여줄 문구만 꺼낸다. */
async function errorMessageOf(res: Response): Promise<string> {
  try {
    const parsed = errorBodySchema.safeParse(await res.json());
    if (parsed.success) return parsed.data.message;
  } catch {
    // JSON 이 아니면 기본 문구
  }
  return GENERIC_ERROR;
}

export function ChatView({
  conversationId: initialId,
  initialMessages,
}: ChatViewProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatViewMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conversationIdRef = useRef<string | undefined>(initialId);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLLIElement>(null);

  // 화면을 떠나면 진행 중인 요청을 끊어 서버가 LLM 호출을 멈추게 한다.
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    // 새 메시지·delta 가 올 때마다 맨 아래로 스크롤한다.
    if (messages.length > 0)
      bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function appendToAssistant(assistantId: string, text: string) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === assistantId ? { ...m, content: m.content + text } : m,
      ),
    );
  }

  /** 같은 id 의 칩은 상태만 바꾸고(running → ok 등), 처음 보는 id 면 추가한다. */
  function upsertTool(assistantId: string, tool: ToolChipData) {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== assistantId) return m;
        const tools = m.tools ?? [];
        const exists = tools.some((t) => t.id === tool.id);
        return {
          ...m,
          tools: exists
            ? tools.map((t) => (t.id === tool.id ? tool : t))
            : [...tools, tool],
        };
      }),
    );
  }

  /** 글도 칩도 없는 빈 말풍선을 지운다. 칩이 있으면 무슨 일이 있었는지 보이도록 남긴다. */
  function removeIfEmpty(assistantId: string) {
    setMessages((prev) =>
      prev.filter(
        (m) =>
          m.id !== assistantId ||
          m.content !== "" ||
          (m.tools?.length ?? 0) > 0,
      ),
    );
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = input.trim();
    if (message === "" || pending) return;

    const assistantId = nextId();
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: "user", content: message },
      { id: assistantId, role: "assistant", content: "" },
    ]);
    setInput("");
    setError(null);
    setPending(true);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversationId: conversationIdRef.current,
          message,
        }),
        signal: controller.signal,
      });
      if (!res.ok || res.body === null) {
        setError(await errorMessageOf(res));
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return;
      }

      const parser = createNdjsonParser();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      const startedNew = conversationIdRef.current === undefined;
      let terminal: "done" | "error" | undefined;
      let finished = false;
      while (!finished) {
        const { value, done } = await reader.read();
        const events = done ? parser.flush() : parser.push(value);
        for (const ev of events) {
          if (ev.type === "meta") {
            if (conversationIdRef.current === undefined) {
              conversationIdRef.current = ev.conversationId;
              // 새 대화: 페이지를 다시 그리지 않고 주소만 /chat/{id} 로 바꾼다.
              window.history.replaceState(
                null,
                "",
                `/chat/${ev.conversationId}`,
              );
            }
          } else if (ev.type === "delta") {
            appendToAssistant(assistantId, ev.text);
          } else if (ev.type === "tool") {
            upsertTool(assistantId, {
              id: ev.id,
              name: ev.name,
              status: ev.status,
              ...(ev.summary === undefined ? {} : { summary: ev.summary }),
            });
          } else if (ev.type === "done") {
            terminal = "done";
          } else if (ev.type === "action") {
            // 확인 카드는 2b단계 T3 에서 그린다.
          } else {
            // 부분 응답은 화면에 남기고 오류 문구를 보여준다(Q9).
            terminal = "error";
            setError(ev.message);
          }
        }
        finished = done;
      }
      if (terminal === undefined) setError(GENERIC_ERROR); // done·error 없이 끊김
      if (terminal !== "done") removeIfEmpty(assistantId);
      // 완료든 오류든, 새 대화가 생겼거나 답이 저장됐으면 사이드바(대화 목록)를 갱신한다.
      if (
        terminal === "done" ||
        (startedNew && conversationIdRef.current !== undefined)
      ) {
        router.refresh();
      }
    } catch {
      if (!controller.signal.aborted) setError(GENERIC_ERROR);
      removeIfEmpty(assistantId);
    } finally {
      setPending(false);
      abortRef.current = null;
    }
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
          </li>
        ))}
        <li ref={bottomRef} aria-hidden="true" />
      </ol>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <form className={styles.form} onSubmit={send}>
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

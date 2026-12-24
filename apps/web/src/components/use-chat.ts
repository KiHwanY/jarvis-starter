"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { z } from "zod";
import {
  addAction,
  appendText,
  type ChatViewMessage,
  settleFailedTurn,
  upsertTool,
} from "../lib/chat-messages";
import {
  createAddressOnlyState,
  isAddressOnly,
  withoutMark,
} from "../lib/history-mark";
import { createNdjsonParser } from "../lib/ndjson";
import { isInputLocked, shouldRefresh } from "../lib/new-chat";

/** 서버 JSON 오류 본문(외부 입력)에서 사용자용 문구만 받는다. */
const errorBodySchema = z.object({ message: z.string() });

const GENERIC_ERROR = "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";

let localId = 0;
function nextId(): string {
  localId += 1;
  return `local-${localId}`;
}

/** 이 화면에서 방금 생긴 메시지인지(DB 에서 복원한 것이 아닌지). */
export function isLocalId(id: string): boolean {
  return id.startsWith("local-");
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

export interface UseChatOptions {
  conversationId?: string | undefined;
  initialMessages: ChatViewMessage[];
}

/** 메시지 전송과 응답 스트림 처리. 화면(chat-view)은 상태를 그리기만 한다. */
export function useChat({
  conversationId: initialId,
  initialMessages,
}: UseChatOptions) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatViewMessage[]>(initialMessages);
  const [pending, setPending] = useState(false);
  const [stoppable, setStoppable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const conversationIdRef = useRef<string | undefined>(initialId);
  const abortRef = useRef<AbortController | null>(null);

  // 화면을 떠나면 진행 중인 요청을 끊어 서버가 LLM 호출을 멈추게 한다.
  useEffect(() => () => abortRef.current?.abort(), []);

  // 저장된 대화 화면이 제대로 열렸으면(답이 성공했거나 새로 읽었으면) 표시를 지운다.
  useEffect(() => {
    const state: unknown = window.history.state;
    if (initialId !== undefined && isAddressOnly(state))
      window.history.replaceState(withoutMark(Object(state)), "");
  }, [initialId]);

  /** 진행 중인 답을 멈춘다. 그때까지 받은 글은 화면에만 남는다. */
  function stop() {
    abortRef.current?.abort();
  }

  /** 답이 끝나면 저장된 답 전체를 돌려준다. 실패하거나 중지했으면 null. 거절(reject)하지 않는다. */
  async function send(
    message: string,
    inputMode: "text" | "voice" = "text",
  ): Promise<string | null> {
    const assistantId = nextId();
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: "user", content: message },
      { id: assistantId, role: "assistant", content: "" },
    ]);
    setError(null);
    setPending(true);
    // 새 대화는 id 를 받은 뒤에 멈출 수 있다. 그 전에 끊으면 다음 글이 다른 대화로 저장된다.
    setStoppable(conversationIdRef.current !== undefined);
    let answer = "";
    let saved = false;

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversationId: conversationIdRef.current,
          message,
          inputMode,
        }),
        signal: controller.signal,
      });
      if (!res.ok || res.body === null) {
        setError(await errorMessageOf(res));
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return null;
      }

      const parser = createNdjsonParser();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let terminal: "done" | "error" | undefined;
      let finished = false;
      while (!finished) {
        const { value, done } = await reader.read();
        const events = done ? parser.flush() : parser.push(value);
        for (const ev of events) {
          if (ev.type === "meta") {
            setStoppable(true);
            if (conversationIdRef.current === undefined) {
              conversationIdRef.current = ev.conversationId;
              // 새 대화: 페이지를 다시 그리지 않고 주소만 /chat/{id} 로 바꾼다.
              window.history.replaceState(
                createAddressOnlyState(),
                "",
                `/chat/${ev.conversationId}`,
              );
            }
          } else if (ev.type === "delta") {
            answer += ev.text;
            setMessages((prev) => appendText(prev, assistantId, ev.text));
          } else if (ev.type === "tool") {
            const tool = {
              id: ev.id,
              name: ev.name,
              status: ev.status,
              ...(ev.summary === undefined ? {} : { summary: ev.summary }),
            };
            setMessages((prev) => upsertTool(prev, assistantId, tool));
          } else if (ev.type === "action") {
            setMessages((prev) => addAction(prev, assistantId, ev.action));
          } else if (ev.type === "done") {
            terminal = "done";
            saved = true;
          } else {
            // 부분 응답은 화면에 남기고 오류 문구를 보여준다(Q9).
            terminal = "error";
            setError(ev.message);
          }
        }
        finished = done;
      }
      if (terminal === undefined) setError(GENERIC_ERROR); // done·error 없이 끊김
      if (terminal !== "done") {
        setMessages((prev) => settleFailedTurn(prev, assistantId));
      }
      // 사이드바(대화 목록)를 갱신한다. 새 대화는 이때 /chat/{id} 화면으로 새로 만들어진다.
      if (shouldRefresh(terminal)) startRefresh(() => router.refresh());
    } catch {
      if (!controller.signal.aborted) setError(GENERIC_ERROR);
      setMessages((prev) => settleFailedTurn(prev, assistantId));
    } finally {
      setPending(false);
      setStoppable(false);
      abortRef.current = null;
    }
    return saved ? answer : null;
  }

  return {
    messages,
    pending: isInputLocked({
      sending: pending,
      refreshing,
      startedNew: initialId === undefined,
    }),
    /** 지금 답을 받는 중이라 멈출 수 있는지. */
    stoppable,
    error,
    send,
    stop,
    /** 새 대화는 첫 응답이 시작된 뒤에 정해진다. */
    currentConversationId: () => conversationIdRef.current,
  };
}

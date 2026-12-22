"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClickGuard } from "../lib/confirm-state";
import {
  type DeleteMemoryOutcome,
  requestMemoryDelete,
} from "../lib/delete-memory";
import styles from "./memory-list.module.css";

export interface MemoryView {
  id: string;
  content: string;
  /** 서버에서 만든 한국 시간 날짜. */
  savedOn: string;
  conversationId: string | null;
}

interface MemoryListProps {
  memories: readonly MemoryView[];
  max: number;
}

function deletedNotice(
  outcome: Exclude<DeleteMemoryOutcome, { kind: "error" }>,
): string {
  if (outcome.kind === "gone") return "이미 지워졌어요.";
  return outcome.hiddenTurns === 0
    ? "기억을 지웠어요."
    : `기억을 지웠어요. 지난 대화 ${outcome.hiddenTurns}건도 검색에서 뺐어요.`;
}

/** 기억 목록과 삭제. 삭제는 줄 안에서 한 번 더 확인하고, 포커스는 안전한 "취소"로 옮긴다. */
export function MemoryList({ memories, max }: MemoryListProps) {
  const router = useRouter();
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string | null>(null);
  // "삭제"를 더블클릭했을 때 두 번째 클릭이 같은 자리의 "지우기"에 떨어지지 않게 한다.
  const [guard] = useState(createClickGuard);
  const busyRef = useRef(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const returnTo = useRef<string | null>(null);
  const items = memories.filter((m) => !removed.has(m.id));

  useEffect(() => {
    if (confirming !== null) {
      cancelRef.current?.focus();
    } else if (returnTo.current !== null) {
      document.getElementById(returnTo.current)?.focus();
      returnTo.current = null;
    }
  }, [confirming]);

  // 응답을 잃은 삭제가 실제로는 끝났을 수 있다. 새로 읽은 목록에 없으면 확인 줄을 닫고 알린다.
  const vanished =
    confirming !== null && !memories.some((m) => m.id === confirming);
  useEffect(() => {
    if (!vanished) return;
    setConfirming(null);
    setError(null);
    setNotice("이미 지워졌어요.");
    noticeRef.current?.focus({ preventScroll: true });
  }, [vanished]);

  function ask(id: string) {
    if (busyRef.current || !guard.accept()) return;
    setNotice("");
    setError(null);
    setConfirming(id);
  }

  function cancel(id: string) {
    if (busyRef.current) return;
    returnTo.current = `delete-${id}`;
    setError(null);
    setConfirming(null);
  }

  async function remove(id: string) {
    if (busyRef.current || !guard.accept()) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const outcome = await requestMemoryDelete(id);
    busyRef.current = false;
    setBusy(false);
    guard.lock(); // 아래 줄이 올라오므로 이어진 클릭을 버린다.
    if (outcome.kind === "error") {
      setError(outcome.message);
      router.refresh(); // 결과를 모르므로 서버의 실제 목록에 맞춘다.
      return;
    }
    setRemoved((prev) => new Set(prev).add(id));
    setConfirming(null);
    setNotice(deletedNotice(outcome));
    noticeRef.current?.focus({ preventScroll: true });
    // 뒤로 가기로 돌아왔을 때 지운 기억이 캐시에서 다시 보이지 않게 한다.
    router.refresh();
  }

  return (
    <section aria-label="기억 목록">
      <p className={styles.count}>
        기억 {items.length}/{max}
      </p>
      <p ref={noticeRef} role="status" tabIndex={-1} className={styles.notice}>
        {notice}
      </p>
      {items.length === 0 ? (
        <p className={styles.empty}>
          아직 기억한 내용이 없어요. 대화에서 “나 매운 거 못 먹어”처럼 말하면
          기억해요.
        </p>
      ) : (
        <ul className={styles.list}>
          {items.map((m) => (
            <li
              key={m.id}
              className={styles.item}
              data-confirming={confirming === m.id}
            >
              {/* 사용자가 쓴 글이라 텍스트 노드로만 보여준다. */}
              <p id={`memory-${m.id}`} className={styles.content}>
                {m.content}
              </p>
              <p className={styles.meta}>
                {m.savedOn} 저장
                {m.conversationId !== null && (
                  <Link href={`/chat/${m.conversationId}`}>대화 보기</Link>
                )}
              </p>
              {confirming === m.id ? (
                <div className={styles.confirm}>
                  <p id={`ask-${m.id}`}>
                    이 기억을 지울까요? 되돌릴 수 없어요.
                  </p>
                  <button
                    type="button"
                    className={styles.danger}
                    aria-disabled={busy}
                    aria-describedby={`memory-${m.id} ask-${m.id}`}
                    onClick={() => remove(m.id)}
                  >
                    지우기
                  </button>
                  <button
                    ref={cancelRef}
                    type="button"
                    className={styles.button}
                    aria-disabled={busy}
                    aria-describedby={`memory-${m.id} ask-${m.id}`}
                    onClick={() => cancel(m.id)}
                  >
                    취소
                  </button>
                  {error !== null && (
                    <p role="alert" className={styles.error}>
                      {error}
                    </p>
                  )}
                </div>
              ) : (
                <button
                  id={`delete-${m.id}`}
                  type="button"
                  className={styles.button}
                  aria-describedby={`memory-${m.id}`}
                  onClick={() => ask(m.id)}
                >
                  삭제
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

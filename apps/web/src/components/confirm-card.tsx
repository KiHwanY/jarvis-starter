"use client";

import type {
  ActionStatus,
  ActionView,
  ConfirmActionKind,
} from "@jarvis/shared/actions";
import { useEffect, useId, useReducer, useRef } from "react";
import {
  canExpire,
  confirmReducer,
  createClickGuard,
} from "../lib/confirm-state";
import { resolveAction } from "../lib/resolve-action";
import styles from "./confirm-card.module.css";

const TITLES: Record<ConfirmActionKind, string> = {
  delete_memo: "이 메모를 삭제할까요? 되돌릴 수 없어요.",
  delete_event: "이 일정을 삭제할까요? 되돌릴 수 없어요.",
};

const RESULTS: Record<Exclude<ActionStatus, "pending">, string> = {
  done: "삭제했어요",
  cancelled: "취소했어요",
  stale: "내용이 바뀌었거나 이미 없어서 삭제하지 않았어요.",
  expired: "시간이 지나 실행하지 않았어요. 다시 요청해 주세요.",
};

/** 화면의 모든 카드가 함께 쓴다. */
const clickGuard = createClickGuard();

/** 버튼이 사라지기 전에, 포커스가 카드 안에 있으면 결과 문구로 옮긴다(키보드 위치 유지). */
function keepFocus(card: HTMLElement | null, result: HTMLElement | null) {
  if (card?.contains(document.activeElement)) {
    result?.focus({ preventScroll: true });
  }
}

interface ConfirmCardProps {
  action: ActionView;
  /** 서버에서 최종 상태를 받은 뒤 호출한다. */
  onResolved: () => void;
}

/** 되돌리기 어려운 작업의 확인 카드. 버튼에 자동으로 포커스를 주지 않는다(입력창의 Enter 로 실행 방지). */
export function ConfirmCard({ action: initial, onResolved }: ConfirmCardProps) {
  const [state, dispatch] = useReducer(confirmReducer, {
    action: initial,
    busy: false,
    error: null,
  });
  const { action, busy, error } = state;
  const busyRef = useRef(false);
  const cardRef = useRef<HTMLElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const targetId = useId();
  const pending = action.status === "pending";

  // 만료를 화면에 반영한다(판단은 서버).
  const expirable = canExpire(state);
  useEffect(() => {
    if (!expirable) return;
    const timer = setTimeout(
      () => {
        clickGuard.lock();
        keepFocus(cardRef.current, resultRef.current);
        dispatch({ type: "expired" });
      },
      Math.max(0, Date.parse(action.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [expirable, action.expiresAt]);

  async function decide(decision: "confirm" | "cancel") {
    if (busyRef.current || !clickGuard.accept()) return;
    busyRef.current = true;
    dispatch({ type: "sent" });
    const outcome = await resolveAction(action.id, decision);
    busyRef.current = false;
    clickGuard.lock();
    if (outcome.kind === "action") {
      keepFocus(cardRef.current, resultRef.current);
    }
    dispatch({ type: "settled", outcome });
    if (outcome.kind === "action") onResolved();
  }

  return (
    <section
      ref={cardRef}
      className={styles.card}
      data-pending={pending}
      aria-label="확인이 필요한 작업"
    >
      {pending && <p className={styles.title}>{TITLES[action.kind]}</p>}
      {/* 메모·일정 내용은 텍스트 노드로만, 카드 문구와 구분되는 상자 안에 보여준다. */}
      <div id={targetId} className={styles.target}>
        {action.detail !== "" && (
          // biome-ignore lint/a11y/noNoninteractiveTabindex: 긴 내용을 키보드로 스크롤해 읽을 수 있어야 한다.
          <p className={styles.detail} tabIndex={0}>
            {action.detail}
          </p>
        )}
        <p className={styles.caption}>{action.caption}</p>
      </div>
      {pending && (
        <div className={styles.buttons}>
          {/* disabled 는 포커스를 잃게 하므로 aria-disabled 로 표시하고 decide 가 막는다. */}
          <button
            type="button"
            className={styles.confirm}
            aria-disabled={busy}
            aria-describedby={targetId}
            onClick={() => decide("confirm")}
          >
            삭제
          </button>
          <button
            type="button"
            className={styles.cancel}
            aria-disabled={busy}
            aria-describedby={targetId}
            onClick={() => decide("cancel")}
          >
            취소
          </button>
        </div>
      )}
      <p ref={resultRef} role="status" tabIndex={-1} className={styles.result}>
        {action.status === "pending" ? "" : RESULTS[action.status]}
      </p>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </section>
  );
}

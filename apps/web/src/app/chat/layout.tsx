import { getCurrentUserId, listConversations } from "@jarvis/db";
import { APP_NAME } from "@jarvis/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { ConversationLink } from "../../components/conversation-link";
import styles from "./chat-layout.module.css";

// 요청마다 DB 에서 대화 목록을 읽는다(빌드 시 prerender 금지).
export const dynamic = "force-dynamic";

export default async function ChatLayout({
  children,
}: {
  children: ReactNode;
}) {
  const conversations = await listConversations(getCurrentUserId());
  return (
    <div className={styles.shell}>
      <nav className={styles.sidebar} aria-label="대화 목록">
        <Link href="/" className={styles.brand}>
          {APP_NAME}
        </Link>
        <Link href="/chat" className={styles.newChat}>
          <svg
            className={styles.plus}
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <circle
              cx="16"
              cy="16"
              r="14"
              pathLength="100"
              strokeDasharray="20 5"
            />
            <path d="M16 9.5V22.5M9.5 16H22.5" />
          </svg>
          새 대화
        </Link>
        <Link href="/memory" className={styles.memory}>
          기억
        </Link>
        <h2 className={styles.label}>대화 기록</h2>
        <ul className={styles.list}>
          {conversations.map((c) => (
            <li key={c.id} className={styles.item}>
              <ConversationLink id={c.id} title={c.title} />
            </li>
          ))}
        </ul>
      </nav>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

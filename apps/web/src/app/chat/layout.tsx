import { getCurrentUserId, listConversations } from "@jarvis/db";
import Link from "next/link";
import type { ReactNode } from "react";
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
        <Link href="/chat" className={styles.newChat}>
          새 대화
        </Link>
        <ul className={styles.list}>
          {conversations.map((c) => (
            <li key={c.id} className={styles.item}>
              <Link href={`/chat/${c.id}`} title={c.title}>
                {c.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

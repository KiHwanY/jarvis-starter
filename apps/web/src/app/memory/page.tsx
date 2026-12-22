import { getCurrentUserId, listMemories } from "@jarvis/db";
import { formatKstDate } from "@jarvis/shared/time";
import { MAX_MEMORIES } from "@jarvis/tools";
import type { Metadata } from "next";
import Link from "next/link";
import { MemoryList } from "../../components/memory-list";
import styles from "./memory.module.css";

// 요청마다 DB 에서 기억을 읽는다(빌드 시 prerender 금지).
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "기억 · Jarvis" };

export default async function MemoryPage() {
  const memories = await listMemories(getCurrentUserId());
  return (
    <main className={styles.page}>
      <Link href="/chat" className={styles.back}>
        ← 대화로 돌아가기
      </Link>
      <h1 className={styles.title}>기억</h1>
      <p className={styles.lead}>
        자비스가 나에 대해 기억하는 내용이에요. 이 내용은 대화할 때마다 AI
        서비스로 전송돼요.
      </p>
      <MemoryList
        max={MAX_MEMORIES}
        memories={memories.map((m) => ({
          id: m.id,
          content: m.content,
          savedOn: formatKstDate(m.createdAt),
          conversationId: m.conversationId,
        }))}
      />
      <p className={styles.note}>
        기억을 지우면 같은 말이 나온 지난 대화도 검색에서 빼요. 대화에 쓴 글과
        도구 표시는 남고, 다른 말로 바꿔 쓴 대화는 검색될 수 있어요. 이미 AI
        서비스로 보낸 내용은 되돌릴 수 없어요.
      </p>
    </main>
  );
}

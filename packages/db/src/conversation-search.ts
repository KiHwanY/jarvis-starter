import "server-only";
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  lt,
  ne,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, limitWait, type Tx } from "./client";
import { conversations, messages, toolCalls } from "./schema";

/** 검색 단위인 한 차례: 사용자 메시지 1개와 바로 뒤의 답. */
export interface FoundTurn {
  askedAt: Date;
  userText: string;
  assistantText: string;
}

const answer = alias(messages, "answer");

/** 답 바로 앞의 메시지. 답이 없는 메시지는 어느 답의 앞도 아니므로 검색되지 않는다. */
function previousMessage(tx: Tx) {
  return tx
    .select({
      id: messages.id,
      role: messages.role,
      content: messages.content,
      searchable: messages.searchable,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, answer.conversationId),
        lt(messages.createdAt, answer.createdAt),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(1)
    .as("question");
}

/** 지난 대화를 검색한 차례는 뺀다. 예전에 물어본 질문이 실제 내용보다 위에 나오는 것을 막는다. */
function notSearchTurn(tx: Tx): SQL {
  return notExists(
    tx
      .select({ id: toolCalls.id })
      .from(toolCalls)
      .where(
        and(
          eq(toolCalls.messageId, answer.id),
          eq(toolCalls.name, "search_conversations"),
        ),
      ),
  );
}

/**
 * 낱말이 많이 맞은 순, 같으면 최신순. 낱말이 없으면 기간 안의 최신순. 대소문자를 무시한 부분 일치이고
 * LIKE 가 아니라서 % 와 _ 도 글자 그대로 찾는다. 현재 대화와 searchable = false 인 차례는 뺀다.
 */
export function searchTurnsByKeywords(options: {
  userId: string;
  excludeConversationId: string;
  keywords: readonly string[];
  /** [from, to) */
  from?: Date | undefined;
  to?: Date | undefined;
  limit: number;
}): Promise<FoundTurn[]> {
  return db.transaction(async (tx) => {
    await limitWait(tx, 3);
    const question = previousMessage(tx);
    const hits =
      options.keywords.length === 0
        ? sql<number>`1`
        : sql<number>`(${sql.join(
            options.keywords.map(
              (word) =>
                sql`(position(lower(normalize(${word}::text, NFC)) in lower(normalize(${question.content} || ' ' || ${answer.content}, NFC))) > 0)::int`,
            ),
            sql` + `,
          )})`;
    return tx
      .select({
        askedAt: question.createdAt,
        userText: question.content,
        assistantText: answer.content,
      })
      .from(answer)
      .innerJoin(conversations, eq(conversations.id, answer.conversationId))
      .innerJoinLateral(question, eq(question.role, "user"))
      .where(
        and(
          eq(conversations.userId, options.userId),
          ne(conversations.id, options.excludeConversationId),
          eq(answer.role, "assistant"),
          eq(answer.searchable, true),
          eq(question.searchable, true),
          notSearchTurn(tx),
          options.from === undefined
            ? undefined
            : gte(question.createdAt, options.from),
          options.to === undefined
            ? undefined
            : lt(question.createdAt, options.to),
          sql`${hits} > 0`,
        ),
      )
      .orderBy(sql`${hits} desc`, desc(question.createdAt), desc(answer.id))
      .limit(options.limit);
  });
}

/** 기억으로 저장할 때와 같은 방식으로 다듬어 비교한다(공백·한글 조합 차이 무시). 뒤의 네 글자는 JS 의 \s 에만 있는 공백이다. */
const normalized = (text: SQL | typeof messages.content) =>
  sql`regexp_replace(normalize(lower(${text}), NFC), '[[:space:]\\u00a0\\u2007\\u202f\\ufeff]+', ' ', 'g')`;

/**
 * 지운 기억의 원본 메시지와 같은 구절이 든 모든 메시지를 검색에서 뺀다. 글은 지우지 않는다.
 * 새로 빠진 차례 수를 돌려준다.
 */
export async function hideTurnsFromSearch(
  tx: Tx,
  userId: string,
  memory: { content: string; sourceMessageId: string | null },
): Promise<number> {
  const hidden = await tx
    .update(messages)
    .set({ searchable: false })
    .where(
      and(
        inArray(
          messages.conversationId,
          tx
            .select({ id: conversations.id })
            .from(conversations)
            .where(eq(conversations.userId, userId)),
        ),
        eq(messages.searchable, true),
        or(
          memory.sourceMessageId === null
            ? undefined
            : eq(messages.id, memory.sourceMessageId),
          sql`position(${normalized(sql`${memory.content}::text`)} in ${normalized(messages.content)}) > 0`,
        ),
      ),
    )
    .returning({ id: messages.id });
  if (hidden.length === 0) return 0;
  const ids = hidden.map((row) => row.id);
  const question = previousMessage(tx);
  const [turns] = await tx
    .select({ value: count() })
    .from(answer)
    .innerJoinLateral(question, eq(question.role, "user"))
    .where(
      and(
        eq(answer.role, "assistant"),
        or(inArray(answer.id, ids), inArray(question.id, ids)),
        notSearchTurn(tx),
      ),
    );
  return turns?.value ?? 0;
}

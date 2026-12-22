import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const messageRole = pgEnum("message_role", ["user", "assistant"]);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // 1단계에는 삭제 기능이 없으므로 ON DELETE 기본값(NO ACTION).
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("conversations_user_updated_idx").on(t.userId, t.updatedAt.desc()),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: messageRole("role").notNull(),
    content: text("content").notNull(),
    // assistant 메시지에만 채운다.
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    model: text("model"),
    // 지난 대화 검색에 쓸지(6단계). 글은 두고 검색에서만 뺄 때 false.
    searchable: boolean("searchable").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("messages_conversation_created_idx").on(
      t.conversationId,
      t.createdAt,
    ),
  ],
);

export const llmUsageDaily = pgTable(
  "llm_usage_daily",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    // Asia/Seoul 기준 날짜(Q4). kstDay() 로 계산한 'YYYY-MM-DD'.
    day: date("day", { mode: "string" }).notNull(),
    requestCount: integer("request_count").notNull().default(0),
    tokenCount: integer("token_count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** 지난 대화 한 차례의 벡터(6단계). 답 메시지에 붙이고 원문은 복사하지 않는다. */
export const messageEmbeddings = pgTable(
  "message_embeddings",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    // 모델이 다르면 비교할 수 없다. 키에 넣어 모델을 오가도 다시 임베딩하지 않게 한다.
    model: text("model").notNull(),
    embedding: vector("embedding", { dimensions: 1024 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.model] })],
);

/** 임베딩하려고 외부로 보낸 글자 수(KST 날짜별). */
export const embeddingUsageDaily = pgTable(
  "embedding_usage_daily",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    day: date("day", { mode: "string" }).notNull(),
    chars: integer("chars").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** 음성 일일 사용량. 단위(초·글자)가 토큰과 달라 LLM 사용량과 따로 둔다. */
export const voiceUsageDaily = pgTable(
  "voice_usage_daily",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    // llm_usage_daily 와 같은 Asia/Seoul 기준 날짜.
    day: date("day", { mode: "string" }).notNull(),
    sttRequestCount: integer("stt_request_count").notNull().default(0),
    sttSeconds: integer("stt_seconds").notNull().default(0),
    ttsChars: integer("tts_chars").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

export const memos = pgTable(
  "memos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    // 대화가 지워져도 메모는 남긴다.
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("memos_user_created_idx").on(t.userId, t.createdAt.desc()),
    check(
      "memos_content_length",
      sql`char_length(${t.content}) between 1 and 1000`,
    ),
  ],
);

/** 사용자가 자신에 대해 말한 사실·선호(6단계). 모든 대화의 LLM 호출에 함께 보낸다. */
export const memories = pgTable(
  "memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    content: text("content").notNull(),
    // 원본 메시지가 지워져도 기억은 남긴다.
    sourceMessageId: uuid("source_message_id").references(() => messages.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("memories_user_content_unique").on(t.userId, t.content),
    check(
      "memories_content_length",
      sql`char_length(${t.content}) between 2 and 100`,
    ),
  ],
);

/** Jarvis 안에만 저장하는 일정(2b단계). 외부 캘린더와 연동하지 않는다. */
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    // 대화가 지워져도 일정은 남긴다.
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    allDay: boolean("all_day").notNull().default(false),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    // 종료를 말하지 않았으면 null. 종일이면 마지막 날 다음 날 00:00(KST).
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("events_user_starts_idx").on(t.userId, t.startsAt),
    check(
      "events_title_length",
      sql`char_length(${t.title}) between 1 and 200`,
    ),
    check("events_ends_after_start", sql`${t.endsAt} > ${t.startsAt}`),
    check(
      "events_all_day_has_end",
      sql`not ${t.allDay} or ${t.endsAt} is not null`,
    ),
  ],
);

export const toolCallStatus = pgEnum("tool_call_status", [
  "ok",
  "error",
  "blocked",
  "confirm_requested",
]);

/** expired 는 저장하지 않고 expires_at 으로 계산한다. */
export const pendingActionStatus = pgEnum("pending_action_status", [
  "pending",
  "done",
  "cancelled",
  "stale",
]);

/** 사용자가 화면에서 확인해야 실행되는 작업(2b단계). assistant 메시지와 함께 저장한다. */
export const pendingActions = pgTable(
  "pending_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    kind: text("kind").notNull(),
    // 대상을 지운 뒤에도 기록이 남아야 해서 FK 를 걸지 않는다.
    targetId: uuid("target_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    detail: text("detail").notNull(),
    caption: text("caption").notNull(),
    status: pendingActionStatus("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("pending_actions_message_seq_idx").on(t.messageId, t.seq)],
);

/** assistant 메시지별 툴 실행 기록. 출력 원문(검색 결과 등)은 저장하지 않는다(Q5). */
export const toolCalls = pgTable(
  "tool_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    status: toolCallStatus("status").notNull(),
    input: jsonb("input").notNull(),
    summary: text("summary").notNull(),
    durationMs: integer("duration_ms").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("tool_calls_message_seq_idx").on(t.messageId, t.seq)],
);

export type Conversation = typeof conversations.$inferSelect;
export type StoredMessage = typeof messages.$inferSelect;
export type ConversationSummary = Pick<
  Conversation,
  "id" | "title" | "updatedAt"
>;
export type CalendarEvent = typeof events.$inferSelect;
export type Memory = typeof memories.$inferSelect;
export type Memo = typeof memos.$inferSelect;
export type PendingAction = typeof pendingActions.$inferSelect;
export type StoredToolCall = typeof toolCalls.$inferSelect;

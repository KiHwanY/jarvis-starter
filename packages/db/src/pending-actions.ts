import "server-only";
import {
  type ActionView,
  confirmActionKindSchema,
} from "@jarvis/shared/actions";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "./client";
import { eventFingerprint, memoFingerprint } from "./fingerprint";
import {
  events,
  memos,
  messages,
  type PendingAction,
  pendingActions,
} from "./schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 확인 카드 초안(에이전트 루프가 모은 것). saveAssistantTurn 이 메시지와 함께 저장한다. */
export type NewPendingAction = Pick<
  PendingAction,
  "kind" | "targetId" | "fingerprint" | "detail" | "caption"
>;

const viewColumns = {
  id: pendingActions.id,
  kind: pendingActions.kind,
  detail: pendingActions.detail,
  caption: pendingActions.caption,
  status: pendingActions.status,
  expiresAt: pendingActions.expiresAt,
  // 만료는 저장하지 않고 DB 시계로 계산한다.
  expired: sql<boolean>`${pendingActions.expiresAt} <= now()`,
};

type ViewRow = Pick<
  PendingAction,
  "id" | "kind" | "detail" | "caption" | "status" | "expiresAt"
> & { expired: boolean };

function toView(row: ViewRow): ActionView {
  return {
    id: row.id,
    kind: confirmActionKindSchema.parse(row.kind),
    detail: row.detail,
    caption: row.caption,
    status: row.status === "pending" && row.expired ? "expired" : row.status,
    expiresAt: row.expiresAt.toISOString(),
  };
}

/** saveAssistantTurn 의 트랜잭션 안에서만 쓴다. 턴이 저장되지 않으면 대기 작업도 없다. */
export async function insertPendingActions(
  tx: Tx,
  turn: { userId: string; messageId: string },
  actions: readonly NewPendingAction[],
): Promise<ActionView[]> {
  if (actions.length === 0) return [];
  const rows = await tx
    .insert(pendingActions)
    .values(
      actions.map((action, seq) => ({
        userId: turn.userId,
        messageId: turn.messageId,
        seq,
        kind: action.kind,
        targetId: action.targetId,
        fingerprint: action.fingerprint,
        detail: action.detail,
        caption: action.caption,
        expiresAt: sql`now() + interval '10 minutes'`,
      })),
    )
    .returning({ ...viewColumns, seq: pendingActions.seq });
  return rows.sort((a, b) => a.seq - b.seq).map(toView);
}

/** 대상이 카드를 만들 때와 같으면 삭제하고 true. 바뀌었거나 없으면 아무것도 지우지 않고 false. */
async function deleteTarget(
  tx: Tx,
  userId: string,
  action: Pick<PendingAction, "kind" | "targetId" | "fingerprint">,
): Promise<boolean> {
  const kind = confirmActionKindSchema.parse(action.kind); // 모르는 종류면 예외 → 롤백
  switch (kind) {
    case "delete_memo": {
      const target = and(
        eq(memos.id, action.targetId),
        eq(memos.userId, userId),
      );
      const [memo] = await tx.select().from(memos).where(target).for("update");
      if (memo === undefined || memoFingerprint(memo) !== action.fingerprint) {
        return false;
      }
      await tx.delete(memos).where(target);
      return true;
    }
    case "delete_event": {
      const target = and(
        eq(events.id, action.targetId),
        eq(events.userId, userId),
      );
      const [event] = await tx
        .select()
        .from(events)
        .where(target)
        .for("update");
      if (
        event === undefined ||
        eventFingerprint(event) !== action.fingerprint
      ) {
        return false;
      }
      await tx.delete(events).where(target);
      return true;
    }
  }
}

export type ResolveResult =
  | {
      kind: "resolved" | "not_pending" | "target_changed";
      action: ActionView;
    }
  | { kind: "not_found" };

/**
 * 사용자의 확인·취소를 처리한다. 확인 API 만 부른다(에이전트 루프에 연결 금지).
 * 상태 변경·대상 비교·삭제가 한 트랜잭션이라 동시에 눌러도 한 번만 실행되고, 실패하면 pending 으로 되돌아간다.
 */
export function resolvePendingAction(
  userId: string,
  id: string,
  decision: "confirm" | "cancel",
): Promise<ResolveResult> {
  return db.transaction(async (tx): Promise<ResolveResult> => {
    const own = and(
      eq(pendingActions.id, id),
      eq(pendingActions.userId, userId),
    );
    const [claimed] = await tx
      .update(pendingActions)
      .set({
        status: decision === "confirm" ? "done" : "cancelled",
        resolvedAt: sql`now()`,
      })
      .where(
        and(
          own,
          eq(pendingActions.status, "pending"),
          sql`${pendingActions.expiresAt} > now()`,
        ),
      )
      .returning({
        ...viewColumns,
        targetId: pendingActions.targetId,
        fingerprint: pendingActions.fingerprint,
      });
    if (claimed === undefined) {
      const [current] = await tx
        .select(viewColumns)
        .from(pendingActions)
        .where(own);
      return current === undefined
        ? { kind: "not_found" }
        : { kind: "not_pending", action: toView(current) };
    }
    if (decision === "cancel") {
      return { kind: "resolved", action: toView(claimed) };
    }

    const deleted = await deleteTarget(tx, userId, claimed);
    // 지운 내용이 확인 기록에 남지 않게 비운다.
    const [finished] = await tx
      .update(pendingActions)
      .set({ detail: "", status: deleted ? "done" : "stale" })
      .where(own)
      .returning(viewColumns);
    if (finished === undefined) throw new Error("pending action disappeared");
    return {
      kind: deleted ? "resolved" : "target_changed",
      action: toView(finished),
    };
  });
}

export type StoredAction = ActionView & { messageId: string; createdAt: Date };

/** 대화의 확인 작업. 최신 메시지 먼저, 같은 메시지 안에서는 만든 순서. */
export async function listActions(
  userId: string,
  conversationId: string,
  limit = 200,
): Promise<StoredAction[]> {
  const rows = await db
    .select({
      ...viewColumns,
      messageId: pendingActions.messageId,
      createdAt: pendingActions.createdAt,
    })
    .from(pendingActions)
    .innerJoin(messages, eq(messages.id, pendingActions.messageId))
    .where(
      and(
        eq(pendingActions.userId, userId),
        eq(messages.conversationId, conversationId),
      ),
    )
    .orderBy(desc(pendingActions.createdAt), pendingActions.seq)
    .limit(limit);
  // 모르는 종류(이후 버전이 만든 행 등) 때문에 대화 전체를 못 여는 일이 없게 건너뛴다.
  return rows
    .filter((row) => confirmActionKindSchema.safeParse(row.kind).success)
    .map((row) => ({
      ...toView(row),
      messageId: row.messageId,
      createdAt: row.createdAt,
    }));
}

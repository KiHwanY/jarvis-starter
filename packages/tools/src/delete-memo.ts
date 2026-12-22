import { formatKst } from "@jarvis/shared/time";
import { z } from "zod";
import { defineConfirmTool } from "./define-confirm-tool";
import type { MemoRow } from "./list-memos";
import { truncate } from "./truncate";
import type { RegisteredTool } from "./types";

const SUMMARY_PREVIEW_CHARS = 40;

const inputSchema = z.object({ memoId: z.uuid() }).strict();

export interface DeleteMemoDeps {
  /** 다른 사용자의 메모이거나 없으면 null. fingerprint 는 실행할 때 같은 대상인지 비교하는 값. */
  findMemo(
    userId: string,
    id: string,
  ): Promise<(MemoRow & { fingerprint: string }) | null>;
}

/** 메모 삭제를 요청하는 확인 카드를 만든다. 삭제는 하지 않는다. */
export function createDeleteMemoTool(deps: DeleteMemoDeps): RegisteredTool {
  return defineConfirmTool<z.infer<typeof inputSchema>>({
    name: "delete_memo",
    description:
      "메모 1건의 삭제 확인 카드를 화면에 띄운다. 이 도구는 삭제하지 않으며, 사용자가 버튼을 눌러야 삭제된다. 사용자가 이번 메시지에서 삭제를 요청했을 때만 쓴다. memoId 는 이번 턴에 list_memos 로 얻은 id 만 쓴다.",
    inputSchema,
    timeoutMs: 3_000,
    async prepare(input, ctx) {
      const memo = await deps.findMemo(ctx.userId, input.memoId);
      if (memo === null) return null;
      return {
        draft: {
          kind: "delete_memo",
          targetId: memo.id,
          fingerprint: memo.fingerprint,
          detail: memo.content,
          caption: `${formatKst(memo.createdAt)} 저장`,
        },
        summary: `메모 삭제 · ${truncate(memo.content, SUMMARY_PREVIEW_CHARS)}`,
      };
    },
  });
}

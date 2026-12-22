import { z } from "zod";
import { defineConfirmTool } from "./define-confirm-tool";
import { formatEventTime } from "./event-time";
import type { EventRow } from "./list-events";
import { truncate } from "./truncate";
import type { RegisteredTool } from "./types";

const SUMMARY_PREVIEW_CHARS = 40;

const inputSchema = z.object({ eventId: z.uuid() }).strict();

export interface DeleteEventDeps {
  /** 다른 사용자의 일정이거나 없으면 null. fingerprint 는 실행할 때 같은 대상인지 비교하는 값. */
  findEvent(
    userId: string,
    id: string,
  ): Promise<(EventRow & { fingerprint: string }) | null>;
}

/** 일정 삭제를 요청하는 확인 카드를 만든다. 삭제는 하지 않는다. */
export function createDeleteEventTool(deps: DeleteEventDeps): RegisteredTool {
  return defineConfirmTool<z.infer<typeof inputSchema>>({
    name: "delete_event",
    description:
      "일정 1건의 삭제 확인 카드를 화면에 띄운다. 이 도구는 삭제하지 않으며, 사용자가 버튼을 눌러야 삭제된다. 사용자가 이번 메시지에서 삭제를 요청했을 때만 쓴다. eventId 는 이번 턴에 list_events 로 얻은 id 만 쓴다.",
    inputSchema,
    timeoutMs: 3_000,
    async prepare(input, ctx) {
      const event = await deps.findEvent(ctx.userId, input.eventId);
      if (event === null) return null;
      return {
        draft: {
          kind: "delete_event",
          targetId: event.id,
          fingerprint: event.fingerprint,
          detail: event.title,
          caption: formatEventTime(event),
        },
        summary: `일정 삭제 · ${truncate(event.title, SUMMARY_PREVIEW_CHARS)}`,
      };
    },
  });
}

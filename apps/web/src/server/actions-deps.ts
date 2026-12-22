import "server-only";
import { getCurrentUserId, resolvePendingAction } from "@jarvis/db";
import { env } from "@jarvis/shared/env";
import type { ActionDeps } from "./actions";

/** 실제 DB 로 연결된 확인 API 의존성. resolvePendingAction 은 여기서만 연결한다(에이전트 루프 금지). */
export function createActionDeps(): ActionDeps {
  return {
    userId: getCurrentUserId(),
    appOrigin: env.APP_ORIGIN,
    resolvePendingAction,
    log: (line) => console.info(line),
  };
}

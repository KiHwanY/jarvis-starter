import "server-only";
import { deleteMemory, getCurrentUserId } from "@jarvis/db";
import { env } from "@jarvis/shared/env";
import type { MemoryDeps } from "./memories";

/** 실제 DB 로 연결된 삭제 의존성. deleteMemory 는 여기서만 연결한다(에이전트 루프 금지). */
export function createMemoryDeps(): MemoryDeps {
  return {
    userId: getCurrentUserId(),
    appOrigin: env.APP_ORIGIN,
    deleteMemory,
    log: (line) => console.info(line),
  };
}

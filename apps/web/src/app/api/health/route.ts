import { pingDb } from "@jarvis/db";

// 요청마다 실제 DB 상태를 확인한다(캐시 금지).
export const dynamic = "force-dynamic";

export type HealthResponse =
  { status: "ok"; db: "ok" } | { status: "degraded"; db: "error" };

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(): Promise<Response> {
  const dbOk = await pingDb(2000);
  const body: HealthResponse = dbOk
    ? { status: "ok", db: "ok" }
    : { status: "degraded", db: "error" };
  return Response.json(body, { status: dbOk ? 200 : 503, headers: NO_STORE });
}

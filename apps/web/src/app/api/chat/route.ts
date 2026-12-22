import { chatRequestSchema } from "../../../lib/chat-types";
import { runChat } from "../../../server/chat";
import { createChatDeps } from "../../../server/chat-deps";
import { isJsonRequest } from "../../../server/is-json";
import { ndjsonResponse } from "../../../server/ndjson-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function invalidRequest(): Response {
  return Response.json(
    { error: "invalid_request" },
    { status: 400, headers: NO_STORE },
  );
}

export async function POST(req: Request): Promise<Response> {
  if (!isJsonRequest(req)) {
    return Response.json(
      { error: "unsupported_media" },
      { status: 415, headers: NO_STORE },
    );
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return invalidRequest(); // JSON 이 아닌 본문
  }
  const parsed = chatRequestSchema.safeParse(raw);
  if (!parsed.success) return invalidRequest();

  try {
    const result = await runChat(parsed.data, req.signal, createChatDeps());
    if (result.type === "json") {
      return Response.json(result.body, {
        status: result.status,
        headers: NO_STORE,
      });
    }
    return ndjsonResponse(result.events);
  } catch (error) {
    // 스트림 시작 전 서버 오류(DB 등). 원문은 응답·로그에 넣지 않는다.
    console.error(
      `[chat] internal error: ${error instanceof Error ? error.name : "unknown"}`,
    );
    return Response.json(
      { error: "internal" },
      { status: 500, headers: NO_STORE },
    );
  }
}

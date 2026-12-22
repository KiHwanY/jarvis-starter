import { env } from "@jarvis/shared/env";
import { type NextRequest, NextResponse } from "next/server";
import { checkAccess, toAccessConfig } from "./server/access";

const config = toAccessConfig(env);
const NO_STORE = { "Cache-Control": "no-store" } as const;

/** 모든 요청의 관문. matcher 를 두지 않아 새 화면·API·정적 파일도 빠짐없이 거친다. */
export function proxy(request: NextRequest): Response {
  const { pathname } = request.nextUrl;
  const result = checkAccess(
    { method: request.method, pathname, headers: request.headers },
    config,
  );
  if (result.ok) return NextResponse.next();
  // 주소와 계정은 남기지 않는다.
  console.warn(`[access] denied reason=${result.reason}`);
  if (pathname.startsWith("/api/")) {
    return Response.json(
      { error: "forbidden" },
      { status: 403, headers: NO_STORE },
    );
  }
  return new Response("이 주소나 계정으로는 열 수 없어요.", {
    status: 403,
    headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" },
  });
}

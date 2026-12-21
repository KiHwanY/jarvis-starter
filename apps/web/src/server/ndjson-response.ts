import type { ChatStreamEvent } from "../lib/chat-types";

const encoder = new TextEncoder();

/** 이벤트를 한 줄씩 JSON 으로 내보내는 스트리밍 응답. 클라이언트가 끊으면 생성기를 닫는다. */
export function ndjsonResponse(
  events: AsyncGenerator<ChatStreamEvent>,
): Response {
  // 클라이언트가 끊은 뒤 대기 중이던 next() 가 끝나면 enqueue 가 TypeError 를 낸다. 그 경우는 조용히 끝낸다.
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await events.next();
        if (cancelled) return;
        if (next.done) {
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`));
      } catch (error) {
        // 원본 에러(연결 문자열·업스트림 원문이 섞일 수 있음)는 스트림 밖으로 내보내지 않는다.
        console.error(
          `[chat] stream failed: ${error instanceof Error ? error.name : "unknown"}`,
        );
        controller.error(new Error("chat stream failed"));
      }
    },
    async cancel() {
      cancelled = true;
      await events.return(undefined);
    },
  });
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

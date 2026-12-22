import "server-only";

export type LimitedBody =
  { ok: true; bytes: Uint8Array<ArrayBuffer> } | { ok: false };

/**
 * 요청 본문을 maxBytes 까지만 읽는다. 넘으면 나머지를 받지 않고 { ok: false }.
 * Content-Length 는 거짓이거나 없을 수 있어(chunked) 실제로 읽은 바이트도 센다.
 * signal 이 끊기면 읽기를 멈추고 그 이유를 throw 한다(느린 업로드가 연결을 붙잡지 않게).
 */
export async function readLimitedBody(
  request: Request,
  maxBytes: number,
  signal: AbortSignal,
): Promise<LimitedBody> {
  signal.throwIfAborted();
  if (Number(request.headers.get("content-length")) > maxBytes) {
    // 정리 실패는 결과에 영향이 없어 무시한다.
    void request.body?.cancel().catch(() => {});
    return { ok: false };
  }
  if (request.body === null) return { ok: true, bytes: new Uint8Array() };

  const reader = request.body.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      // cancel() 된 스트림은 done 으로 끝나므로, 잘린 본문을 정상으로 보지 않게 확인한다.
      signal.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        cancel();
        return { ok: false };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes };
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

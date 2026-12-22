import { SpeechError } from "./types";

export const ELEVENLABS_API_URL = "https://api.elevenlabs.io/v1";

/**
 * 공급자 호출과 본문 읽기를 한 번에 한다. 재시도 없음.
 * 오류 객체·응답 본문에는 요청 정보가 섞일 수 있어 버리고 SpeechError 코드만 남긴다.
 */
export async function fetchSpeech<T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const failure = () =>
    new SpeechError(signal.aborted ? "aborted" : "upstream");
  let response: Response;
  try {
    // 다른 호스트로 리다이렉트되면 xi-api-key 헤더가 따라가므로 허용하지 않는다.
    response = await fetchImpl(url, { ...init, redirect: "error", signal });
  } catch {
    throw failure();
  }
  if (!response.ok) {
    // 읽지 않은 본문이 연결을 붙잡지 않게 버린다. 정리 실패는 결과에 영향이 없어 무시한다.
    void response.body?.cancel().catch(() => {});
    throw new SpeechError(
      response.status === 429 ? "rate_limited" : "upstream",
    );
  }
  try {
    return await read(response);
  } catch {
    throw failure();
  }
}

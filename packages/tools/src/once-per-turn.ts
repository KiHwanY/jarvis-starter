/** 기억 상한(오래된 것부터 버림). */
const DEDUPE_LIMIT = 200;

/**
 * 모델이 같은 턴에 같은 저장을 두 번 부르면 첫 결과를 돌려준다. 턴을 넘는 중복은 허용한다.
 * 실패한 저장은 기억하지 않는다(재시도 가능).
 */
export function createOncePerTurn<O>() {
  const inFlight = new Map<string, Promise<O>>();
  return (turnId: string, input: string, run: () => Promise<O>): Promise<O> => {
    const key = `${turnId}\u0000${input}`;
    const existing = inFlight.get(key);
    if (existing !== undefined) return existing;
    const running = run();
    // 그사이 같은 키로 새로 등록된 항목은 지우지 않는다.
    running.catch(() => {
      if (inFlight.get(key) === running) inFlight.delete(key);
    });
    inFlight.set(key, running);
    if (inFlight.size > DEDUPE_LIMIT) {
      const oldest = inFlight.keys().next().value;
      if (oldest !== undefined) inFlight.delete(oldest);
    }
    return running;
  };
}

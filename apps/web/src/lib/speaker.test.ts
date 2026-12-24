import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  READ_BLOCKED_NOTICE,
  READ_FAILED_NOTICE,
  SPEAKER_IDLE,
  Speaker,
} from "./speaker";
import { VOICE_ERROR_MESSAGES } from "./voice-types";

class FakeAudio extends EventTarget {
  src = "";
  play = vi.fn(async () => {});
  pause = vi.fn(() => {
    this.dispatchEvent(new Event("pause"));
  });
}

function setup() {
  const audio = new FakeAudio();
  let urls = 0;
  const deps = {
    createAudio: vi.fn(() => audio as unknown as HTMLAudioElement),
    fetch: vi.fn(
      async (_url: string, _init: RequestInit) => new Response("소리"),
    ),
    createUrl: vi.fn(() => {
      urls += 1;
      return `blob:${urls}`;
    }),
    revokeUrl: vi.fn(),
  };
  const speaker = new Speaker(deps);
  const detach = speaker.attach(undefined);
  return { speaker, detach, audio, deps };
}

const blocked = () => {
  throw new DOMException("", "NotAllowedError");
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Speaker", () => {
  it("음성을 받아 재생하고, 끝나면 대기로 돌아간다", async () => {
    const { speaker, audio, deps } = setup();
    const done = speaker.speak("안녕하세요", "a");
    expect(speaker.state.phase).toBe("loading");
    await done;
    expect(speaker.state.phase).toBe("playing");
    expect(deps.fetch.mock.calls[0]?.[0]).toBe("/api/tts");
    expect(deps.fetch.mock.calls[0]?.[1].body).toBe('{"text":"안녕하세요"}');
    audio.dispatchEvent(new Event("ended"));
    expect(speaker.state).toEqual(SPEAKER_IDLE);
  });

  it("같은 답은 다시 요청하지 않고, 다른 답을 읽으면 이전 음성을 버린다", async () => {
    const { speaker, deps } = setup();
    await speaker.speak("가", "a");
    await speaker.speak("가", "a");
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    await speaker.speak("나", "a");
    expect(deps.fetch).toHaveBeenCalledTimes(2);
    expect(deps.revokeUrl).toHaveBeenCalledExactlyOnceWith("blob:1");
  });

  it("자동재생이 막히면 안내하고, 다시 누르면 받은 음성으로 재생한다", async () => {
    const { speaker, audio, deps } = setup();
    audio.play.mockImplementationOnce(blocked);
    await speaker.speak("가", "a");
    expect(speaker.state).toEqual({
      phase: "idle",
      notice: READ_BLOCKED_NOTICE,
    });
    await speaker.speak("가", "a");
    expect(speaker.state.phase).toBe("playing");
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  it("받는 중에 멈추면 요청을 끊고 재생하지 않는다", async () => {
    const { speaker, audio, deps } = setup();
    let signal: AbortSignal | null | undefined;
    let answer = (_: Response) => {};
    deps.fetch.mockImplementation((_url, init) => {
      signal = init.signal;
      return new Promise<Response>((resolve) => {
        answer = resolve;
      });
    });
    const done = speaker.speak("가", "a");
    speaker.stop();
    expect(signal?.aborted).toBe(true);
    answer(new Response("늦은 소리"));
    await done;
    expect(audio.play).not.toHaveBeenCalled();
    expect(speaker.state).toEqual(SPEAKER_IDLE);
  });

  it("한도 초과는 한도 문구로, 나머지 실패는 읽지 못했다고 알린다", async () => {
    const cases: [() => Promise<Response>, string][] = [
      [
        async () =>
          Response.json(
            { error: "daily_limit_exceeded", message: "x" },
            { status: 429 },
          ),
        VOICE_ERROR_MESSAGES.daily_limit_exceeded,
      ],
      [
        async () =>
          Response.json({ error: "upstream", message: "x" }, { status: 502 }),
        READ_FAILED_NOTICE,
      ],
      [async () => new Response("<html>", { status: 500 }), READ_FAILED_NOTICE],
      [
        async () => {
          throw new TypeError("offline");
        },
        READ_FAILED_NOTICE,
      ],
    ];
    for (const [respond, notice] of cases) {
      const { speaker, deps } = setup();
      deps.fetch.mockImplementation(respond);
      await speaker.speak("가", "a");
      expect(speaker.state).toEqual({ phase: "idle", notice });
    }
  });

  it("너무 긴 답은 서버 상한까지만 보낸다", async () => {
    const { speaker, deps } = setup();
    await speaker.speak("가".repeat(30_000), "a");
    const body: unknown = JSON.parse(
      String(deps.fetch.mock.calls[0]?.[1].body),
    );
    expect(body).toEqual({ text: "가".repeat(20_000) });
  });

  it("새 대화가 저장된 화면으로 바뀌어도 계속 읽는다", async () => {
    const { speaker, detach } = setup();
    await speaker.speak("가", "a");
    // React 는 이전 화면을 먼저 떼고 새 화면을 붙인다. StrictMode 는 한 번 더 뗐다 붙인다.
    detach();
    speaker.attach("a")();
    speaker.attach("a");
    vi.runAllTimers();
    expect(speaker.state.phase).toBe("playing");
  });

  it("다른 대화로 가거나 대화 화면을 떠나면 멈춘다", async () => {
    const other = setup();
    await other.speaker.speak("가", "a");
    other.speaker.attach("b");
    expect(other.speaker.state).toEqual(SPEAKER_IDLE);

    const left = setup();
    await left.speaker.speak("가", "a");
    left.detach();
    vi.runAllTimers();
    expect(left.speaker.state).toEqual(SPEAKER_IDLE);
    expect(left.audio.pause).toHaveBeenCalled();
    expect(left.deps.revokeUrl).toHaveBeenCalledTimes(1);
  });

  it("답이 끝난 순간 화면을 떠났으면 읽지 않는다", async () => {
    const gone = setup();
    gone.detach();
    await gone.speaker.speak("가", "a");
    expect(gone.deps.fetch).not.toHaveBeenCalled();

    const moved = setup();
    moved.speaker.attach("b");
    await moved.speaker.speak("가", "a");
    expect(moved.deps.fetch).not.toHaveBeenCalled();
  });

  it("받는 중에 같은 답을 또 누르면 다시 요청하지 않는다", async () => {
    const { speaker, deps } = setup();
    await Promise.all([speaker.speak("가", "a"), speaker.speak("가", "a")]);
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    expect(speaker.state.phase).toBe("playing");
  });

  it("실패한 답은 다시 눌러 요청할 수 있다", async () => {
    const { speaker, deps } = setup();
    deps.fetch.mockRejectedValueOnce(new TypeError("offline"));
    await speaker.speak("가", "a");
    await speaker.speak("가", "a");
    expect(deps.fetch).toHaveBeenCalledTimes(2);
    expect(speaker.state.phase).toBe("playing");
  });

  it("전화처럼 밖에서 멈추면 대기로, 재생 오류면 안내로 바뀐다", async () => {
    const { speaker, audio } = setup();
    await speaker.speak("가", "a");
    audio.dispatchEvent(new Event("pause"));
    expect(speaker.state).toEqual(SPEAKER_IDLE);
    await speaker.speak("가", "a");
    audio.dispatchEvent(new Event("error"));
    expect(speaker.state).toEqual({
      phase: "idle",
      notice: READ_FAILED_NOTICE,
    });
  });

  it("무음 재생이 끝나기 전에 읽기를 시작해도 답을 재생하고 무음은 정리한다", async () => {
    const { speaker, audio, deps } = setup();
    audio.play.mockImplementationOnce(async () => {
      await Promise.resolve();
      throw new DOMException("", "AbortError");
    });
    speaker.unlock();
    await speaker.speak("가", "a");
    expect(speaker.state.phase).toBe("playing");
    expect(audio.src).toBe("blob:2");
    expect(deps.revokeUrl).toHaveBeenCalledExactlyOnceWith("blob:1");
  });

  it("잠금은 풀릴 때까지만 시도하고, 읽는 중에는 건드리지 않는다", async () => {
    const { speaker, audio } = setup();
    audio.play.mockImplementationOnce(async () => blocked());
    speaker.unlock();
    await vi.advanceTimersByTimeAsync(0);
    speaker.unlock();
    await vi.advanceTimersByTimeAsync(0);
    speaker.unlock();
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(speaker.state).toEqual(SPEAKER_IDLE);

    const reading = setup();
    void reading.speaker.speak("가", "a");
    reading.speaker.unlock();
    expect(reading.audio.play).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MICROPHONE_LOST_NOTICE,
  microphoneNotice,
  START_FAILED_NOTICE,
  TOO_SHORT_NOTICE,
  VoiceSession,
} from "./voice-session";
import { VOICE_ERROR_MESSAGES } from "./voice-types";

/** stop() 뒤에 dataavailable·stop 이 차례로 오는 실제 순서를 흉내 낸다. */
class FakeRecorder extends EventTarget {
  state: RecordingState = "inactive";
  readonly mimeType = "audio/webm;codecs=opus";
  data = "소리";

  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    queueMicrotask(() => {
      this.dispatchEvent(
        Object.assign(new Event("dataavailable"), {
          data: new Blob([this.data]),
        }),
      );
      this.dispatchEvent(new Event("stop"));
    });
  }
}

function setup() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const recorder = new FakeRecorder();
  const deps = {
    openMicrophone: vi.fn(async () => stream),
    createRecorder: vi.fn(() => recorder as unknown as MediaRecorder),
    fetch: vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ text: "지금 몇 시야" }),
    ),
    now: () => Date.now(),
    sendTranscript: vi.fn(async (_text: string) => {}),
  };
  const session = new VoiceSession(deps);
  const press = () => session.dispatch({ type: "press", at: Date.now() });
  const release = () => session.dispatch({ type: "release", at: Date.now() });
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** 누르고 ms 동안 말한 뒤 뗀다. */
  const speak = async (ms: number) => {
    press();
    await wait(ms);
    release();
    await wait(0);
  };
  return {
    session,
    deps,
    recorder,
    track,
    stream,
    press,
    release,
    wait,
    speak,
  };
}

const notice = (session: VoiceSession) =>
  session.state.phase === "idle" ? session.state.notice : session.state.phase;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("VoiceSession", () => {
  it("누르고 말한 뒤 떼면 인식해서 보내고 마이크를 끈다", async () => {
    const { session, deps, track, speak } = setup();
    await speak(1000);
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = deps.fetch.mock.calls[0] ?? [];
    expect(url).toBe("/api/stt");
    expect(init?.headers).toEqual({ "content-type": "audio/webm;codecs=opus" });
    expect(deps.sendTranscript).toHaveBeenCalledExactlyOnceWith("지금 몇 시야");
    expect(track.stop).toHaveBeenCalled();
    expect(session.state).toEqual({ phase: "idle", notice: null });
  });

  it("짧게 누르면 고정되고 다시 누르면 보낸다", async () => {
    const { session, deps, press, speak, wait } = setup();
    await speak(100);
    expect(session.state.phase).toBe("recording");
    await wait(1000);
    press();
    await wait(0);
    expect(deps.sendTranscript).toHaveBeenCalledTimes(1);
  });

  it("답이 끝날 때까지 answering 이다", async () => {
    const { session, deps, speak, wait } = setup();
    let finish = () => {};
    deps.sendTranscript.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await speak(1000);
    expect(session.state.phase).toBe("answering");
    finish();
    await wait(0);
    expect(session.state.phase).toBe("idle");
  });

  it("녹음 중에 취소하면 올리지 않고 마이크를 끈다", async () => {
    const { session, deps, recorder, track, press, wait } = setup();
    press();
    await wait(1000);
    session.dispatch({ type: "cancel" });
    expect(track.stop).toHaveBeenCalled();
    expect(recorder.state).toBe("inactive");
    await wait(70_000);
    expect(deps.fetch).not.toHaveBeenCalled();
    expect(session.state).toEqual({ phase: "idle", notice: null });
  });

  it("권한을 기다리다 취소하면 늦게 받은 마이크를 바로 끈다", async () => {
    const { session, deps, stream, track, press, wait } = setup();
    let allow = (_: MediaStream) => {};
    deps.openMicrophone.mockImplementation(
      () =>
        new Promise<MediaStream>((resolve) => {
          allow = resolve;
        }),
    );
    press();
    session.dispatch({ type: "cancel" });
    allow(stream);
    await wait(0);
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(deps.createRecorder).not.toHaveBeenCalled();
    expect(session.state.phase).toBe("idle");
  });

  it("인식 중에 취소하면 요청을 끊고 보내지 않는다", async () => {
    const { session, deps, speak, wait } = setup();
    let signal: AbortSignal | null | undefined;
    let answer = (_: Response) => {};
    deps.fetch.mockImplementation((_url, init) => {
      signal = init.signal;
      return new Promise<Response>((resolve) => {
        answer = resolve;
      });
    });
    await speak(1000);
    expect(session.state.phase).toBe("transcribing");
    session.dispatch({ type: "cancel" });
    expect(signal?.aborted).toBe(true);
    answer(Response.json({ text: "늦은 답" }));
    await wait(0);
    expect(deps.sendTranscript).not.toHaveBeenCalled();
    expect(session.state).toEqual({ phase: "idle", notice: null });
  });

  it("0.5초 미만이거나 빈 녹음이면 올리지 않는다", async () => {
    const short = setup();
    await short.speak(400);
    expect(short.deps.fetch).not.toHaveBeenCalled();
    expect(notice(short.session)).toBe(TOO_SHORT_NOTICE);

    const empty = setup();
    empty.recorder.data = "";
    await empty.speak(1000);
    expect(empty.deps.fetch).not.toHaveBeenCalled();
    expect(notice(empty.session)).toBe(TOO_SHORT_NOTICE);
  });

  it("50초에 알리고 60초에 저절로 끝나 보낸다", async () => {
    const { session, deps, speak, wait } = setup();
    await speak(100);
    await wait(49_950);
    expect(session.state).toMatchObject({ endingSoon: true });
    await wait(10_000);
    expect(deps.sendTranscript).toHaveBeenCalledTimes(1);
  });

  it("마이크가 꺼져 스스로 멈추면 보내지 않고 알린다", async () => {
    const { session, deps, recorder, track, press, wait } = setup();
    press();
    await wait(1000);
    recorder.stop();
    await wait(0);
    expect(deps.fetch).not.toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalled();
    expect(notice(session)).toBe(MICROPHONE_LOST_NOTICE);
  });

  it("뗀 직후 녹음이 정리되기 전에 취소해도 올리지 않는다", async () => {
    const { session, deps, press, release, wait } = setup();
    press();
    await wait(1000);
    release();
    session.dispatch({ type: "cancel" });
    await wait(0);
    expect(deps.fetch).not.toHaveBeenCalled();
    expect(session.state).toEqual({ phase: "idle", notice: null });
  });

  it.each(["hidden", "pressLost"] as const)(
    "%s 이면 마이크를 끄고 올리지 않는다",
    async (type) => {
      const { session, deps, track, press, wait } = setup();
      press();
      await wait(1000);
      session.dispatch({ type });
      expect(track.stop).toHaveBeenCalled();
      await wait(0);
      expect(deps.fetch).not.toHaveBeenCalled();
      expect(session.state.phase).toBe("idle");
    },
  );

  it("녹음 오류가 나면 마이크를 끄고 알린다", async () => {
    const { session, recorder, track, press, wait } = setup();
    press();
    await wait(1000);
    recorder.dispatchEvent(new Event("error"));
    expect(track.stop).toHaveBeenCalled();
    expect(notice(session)).toBe(START_FAILED_NOTICE);
  });

  it("녹음기를 만들지 못하면 받은 마이크를 끈다", async () => {
    const { session, deps, track, press, wait } = setup();
    deps.createRecorder.mockImplementation(() => {
      throw new Error("x");
    });
    press();
    await wait(0);
    expect(track.stop).toHaveBeenCalled();
    expect(notice(session)).toBe(START_FAILED_NOTICE);
  });

  it("서버 오류는 서버가 준 고정 문구로, 알 수 없는 응답은 기본 문구로 알린다", async () => {
    const cases: [() => Promise<Response>, string][] = [
      [
        async () =>
          Response.json(
            {
              error: "daily_limit_exceeded",
              message: VOICE_ERROR_MESSAGES.daily_limit_exceeded,
            },
            { status: 429 },
          ),
        VOICE_ERROR_MESSAGES.daily_limit_exceeded,
      ],
      [
        async () => Response.json({ error: "forbidden" }, { status: 403 }),
        VOICE_ERROR_MESSAGES.internal,
      ],
      [async () => new Response("<html>"), VOICE_ERROR_MESSAGES.internal],
      [
        async () => {
          throw new TypeError("offline");
        },
        VOICE_ERROR_MESSAGES.internal,
      ],
    ];
    for (const [respond, expected] of cases) {
      const { session, deps, speak } = setup();
      deps.fetch.mockImplementation(respond);
      await speak(1000);
      expect(notice(session)).toBe(expected);
      expect(deps.sendTranscript).not.toHaveBeenCalled();
    }
  });

  it("실패한 뒤 다시 누르면 새로 녹음한다", async () => {
    const { session, deps, speak } = setup();
    deps.openMicrophone.mockRejectedValueOnce(
      new DOMException("", "NotAllowedError"),
    );
    await speak(1000);
    expect(notice(session)).toContain("마이크 권한이 꺼져 있어요");
    await speak(1000);
    expect(deps.sendTranscript).toHaveBeenCalledTimes(1);
  });
});

describe("microphoneNotice", () => {
  it.each([
    ["NotAllowedError", "마이크 권한이 꺼져 있어요"],
    ["NotFoundError", "마이크를 찾지 못했어요."],
    ["NotReadableError", "다른 앱이 마이크를 쓰고 있는지"],
    ["AbortError", START_FAILED_NOTICE],
  ])("%s", (name, text) => {
    expect(microphoneNotice(new DOMException("", name))).toContain(text);
  });
});

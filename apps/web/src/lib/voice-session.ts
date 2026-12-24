import {
  IDLE,
  type VoiceEvent,
  type VoiceState,
  voiceReducer,
} from "./voice-machine";
import {
  MAX_AUDIO_BYTES,
  MAX_RECORDING_MS,
  MIN_RECORDING_MS,
  sttResponseSchema,
  VOICE_ERROR_MESSAGES,
  voiceErrorResponseSchema,
} from "./voice-types";

/** 끝나기 얼마 전에 "곧 끝나요"를 알릴지. */
const ENDING_SOON_MS = 10_000;

export const TOO_SHORT_NOTICE = "너무 짧아요. 조금 더 길게 말해 주세요.";
export const START_FAILED_NOTICE = "녹음하지 못했어요. 다시 시도해 주세요.";
export const MICROPHONE_LOST_NOTICE =
  "마이크가 꺼져서 보내지 않았어요. 다시 눌러 말해 주세요.";

/** 마이크를 열지 못한 이유를 사용자 문구로 바꾼다. */
export function microphoneNotice(error: unknown): string {
  switch (error instanceof Error ? error.name : "") {
    case "NotAllowedError":
      return "마이크 권한이 꺼져 있어요. 브라우저나 휴대폰 설정에서 이 사이트의 마이크를 허용해 주세요.";
    case "NotFoundError":
      return "마이크를 찾지 못했어요.";
    case "NotReadableError":
      return "마이크를 열지 못했어요. 다른 앱이 마이크를 쓰고 있는지 확인해 주세요.";
    default:
      return START_FAILED_NOTICE;
  }
}

/** 브라우저 기능. 테스트에서는 가짜로 바꾼다. */
export interface VoiceSessionDeps {
  openMicrophone(): Promise<MediaStream>;
  createRecorder(stream: MediaStream): MediaRecorder;
  fetch(url: string, init: RequestInit): Promise<Response>;
  now(): number;
  /** 인식한 글을 대화로 보낸다. 답이 끝나면(실패·중지 포함) 끝난다. */
  sendTranscript(text: string): Promise<void>;
}

/** 누를 때마다 새로 만든다. 끝난 뒤 늦게 도착한 마이크·응답은 signal 로 걸러 낸다. */
interface Take {
  controller: AbortController;
  stream: MediaStream | null;
  recorder: MediaRecorder | null;
  timers: ReturnType<typeof setTimeout>[];
  startedAt: number;
  stoppedAt: number;
}

function closeMicrophone(take: Take): void {
  for (const timer of take.timers.splice(0)) clearTimeout(timer);
  if (take.recorder !== null && take.recorder.state !== "inactive")
    take.recorder.stop();
  for (const track of take.stream?.getTracks() ?? []) track.stop();
}

/** 녹음 → 인식 → 전송을 상태 기계에 연결한다. 화면은 state 를 읽고 dispatch 로 알리기만 한다. */
export class VoiceSession {
  state: VoiceState = IDLE;
  readonly #deps: VoiceSessionDeps;
  readonly #listeners = new Set<() => void>();
  #take: Take | null = null;

  constructor(deps: VoiceSessionDeps) {
    this.#deps = deps;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly getState = (): VoiceState => this.state;

  readonly dispatch = (event: VoiceEvent): void => {
    const previous = this.state;
    this.state = voiceReducer(previous, event);
    if (this.state === previous) return;
    if (this.state.phase !== previous.phase) this.#onPhase();
    for (const listener of this.#listeners) listener();
  };

  #onPhase(): void {
    const take = this.#take;
    if (this.state.phase === "requesting") {
      void this.#start();
    } else if (this.state.phase === "transcribing" && take !== null) {
      take.stoppedAt = this.#deps.now();
      closeMicrophone(take); // stop 이벤트가 오면 #upload 로 이어진다.
    } else if (this.state.phase === "idle" && take !== null) {
      this.#take = null;
      take.controller.abort();
      closeMicrophone(take);
    }
  }

  async #start(): Promise<void> {
    const take: Take = {
      controller: new AbortController(),
      stream: null,
      recorder: null,
      timers: [],
      startedAt: 0,
      stoppedAt: 0,
    };
    this.#take = take;
    const { signal } = take.controller;
    const chunks: Blob[] = [];
    try {
      take.stream = await this.#deps.openMicrophone();
      if (signal.aborted) {
        closeMicrophone(take); // 이미 취소했다. 늦게 받은 마이크는 바로 끈다.
        return;
      }
      const recorder = this.#deps.createRecorder(take.stream);
      take.recorder = recorder;
      recorder.addEventListener("dataavailable", (event) => {
        chunks.push(event.data);
      });
      recorder.addEventListener("error", () => {
        if (!signal.aborted)
          this.dispatch({ type: "fail", notice: START_FAILED_NOTICE });
      });
      recorder.addEventListener("stop", () => {
        if (signal.aborted) return;
        // 브라우저에서 마이크를 끄거나 장치가 뽑혀 스스로 멈췄다. 끄려던 말이 전송되지 않게 버린다.
        if (this.state.phase === "recording") {
          this.dispatch({ type: "fail", notice: MICROPHONE_LOST_NOTICE });
          return;
        }
        const tooShort = take.stoppedAt - take.startedAt < MIN_RECORDING_MS;
        const audio = new Blob(chunks, { type: recorder.mimeType });
        if (tooShort || audio.size === 0)
          this.dispatch({ type: "fail", notice: TOO_SHORT_NOTICE });
        else void this.#upload(audio, signal);
      });
      recorder.start();
      take.startedAt = this.#deps.now();
      take.timers.push(
        setTimeout(
          () => this.dispatch({ type: "endingSoon" }),
          MAX_RECORDING_MS - ENDING_SOON_MS,
        ),
        setTimeout(() => this.dispatch({ type: "finish" }), MAX_RECORDING_MS),
      );
      this.dispatch({ type: "started", at: take.startedAt });
    } catch (error) {
      if (signal.aborted) closeMicrophone(take);
      else this.dispatch({ type: "fail", notice: microphoneNotice(error) });
    }
  }

  async #upload(audio: Blob, signal: AbortSignal): Promise<void> {
    if (audio.size > MAX_AUDIO_BYTES) {
      this.dispatch({
        type: "fail",
        notice: VOICE_ERROR_MESSAGES.audio_too_large,
      });
      return;
    }
    let text: string;
    try {
      const response = await this.#deps.fetch("/api/stt", {
        method: "POST",
        headers: { "content-type": audio.type },
        body: audio,
        signal,
      });
      const body: unknown = await response.json();
      if (signal.aborted) return;
      if (!response.ok) {
        const parsed = voiceErrorResponseSchema.safeParse(body);
        this.dispatch({
          type: "fail",
          notice: parsed.success
            ? parsed.data.message
            : VOICE_ERROR_MESSAGES.internal,
        });
        return;
      }
      text = sttResponseSchema.parse(body).text;
    } catch {
      // 끊긴 연결, JSON 이 아닌 응답. 취소한 것이면 알리지 않는다.
      if (!signal.aborted)
        this.dispatch({ type: "fail", notice: VOICE_ERROR_MESSAGES.internal });
      return;
    }
    this.dispatch({ type: "transcribed" });
    await this.#deps.sendTranscript(text);
    if (!signal.aborted) this.dispatch({ type: "settled" });
  }
}

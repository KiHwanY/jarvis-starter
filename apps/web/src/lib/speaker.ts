import {
  MAX_TTS_INPUT_CHARS,
  VOICE_ERROR_MESSAGES,
  voiceErrorResponseSchema,
} from "./voice-types";

export type SpeakerState =
  | { phase: "idle"; notice: string | null }
  /** 음성을 받는 중. */
  | { phase: "loading" }
  | { phase: "playing" };

export const SPEAKER_IDLE: SpeakerState = { phase: "idle", notice: null };
export const READ_FAILED_NOTICE = "답을 읽지 못했어요.";
export const READ_BLOCKED_NOTICE = "답변이 준비됐어요. 듣기를 눌러 주세요.";

/** 쓰는 기능만 추린 Audio 요소. */
export type SpeakerAudio = Pick<
  HTMLAudioElement,
  "src" | "play" | "pause" | "addEventListener"
>;

/** 브라우저 기능. 테스트에서는 가짜로 바꾼다. */
export interface SpeakerDeps {
  createAudio(): SpeakerAudio;
  fetch(url: string, init: RequestInit): Promise<Response>;
  createUrl(blob: Blob): string;
  revokeUrl(url: string): void;
}

/** 자동재생 잠금을 푸는 데 쓰는 0.1초 무음(8kHz, mono, PCM8). */
function silentWav(): Blob {
  const samples = 800;
  const view = new DataView(new ArrayBuffer(44 + samples));
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  ascii(36, "data");
  view.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) view.setUint8(44 + i, 128); // PCM8 의 무음
  return new Blob([view.buffer], { type: "audio/wav" });
}

/**
 * 답을 음성으로 읽는다. 새 대화는 첫 답 직후 화면이 새로 만들어지므로 화면 밖(모듈)에 하나만 둔다.
 * Audio 요소도 하나를 계속 쓴다. 한 번 잠금을 푼 요소라야 나중에 스스로 재생할 수 있다.
 */
export class Speaker {
  state: SpeakerState = SPEAKER_IDLE;
  readonly #deps: SpeakerDeps;
  readonly #listeners = new Set<() => void>();
  #audio: SpeakerAudio | null = null;
  #unlocked = false;
  /** 마지막으로 읽은 답. 다시 들을 때 비용이 들지 않는다. */
  #cached: { text: string; url: string } | null = null;
  /** 받고 있는 답. 같은 답을 또 누르면 새로 요청하지 않는다(취소해도 비용이 든다). */
  #loading: string | null = null;
  #controller: AbortController | null = null;
  #conversationId: string | undefined;
  #views = 0;

  constructor(deps: SpeakerDeps) {
    this.#deps = deps;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly getState = (): SpeakerState => this.state;

  /** 화면이 열릴 때 부른다. 같은 대화로 이어지면 계속 읽고, 다른 곳으로 가면 멈춘다. */
  attach(conversationId: string | undefined): () => void {
    this.#views += 1;
    if (conversationId !== this.#conversationId) {
      this.stop();
      this.#conversationId = conversationId;
    }
    return () => {
      this.#views -= 1;
      // 새 화면이 바로 이어 붙는지 보고 정한다.
      setTimeout(() => {
        if (this.#views > 0) return;
        this.stop();
        this.#forget();
      });
    };
  }

  /** 사용자가 누르는 순간에 부른다. 무음을 한 번 재생해 두면 답이 왔을 때 스스로 재생할 수 있다. */
  unlock(): void {
    if (this.#unlocked || this.state.phase !== "idle") return;
    const audio = this.#element();
    const url = this.#deps.createUrl(silentWav());
    audio.src = url;
    audio
      .play()
      .then(() => {
        this.#unlocked = true;
      })
      .catch(() => {}) // 아직 허용되지 않음. 다음에 누를 때 다시 해 본다.
      .finally(() => this.#deps.revokeUrl(url));
  }

  stop(): void {
    this.#controller?.abort();
    this.#controller = null;
    this.#loading = null;
    this.#set(SPEAKER_IDLE); // pause 이벤트보다 먼저 바꾼다.
    this.#audio?.pause();
  }

  /** 거절(reject)하지 않는다. 실패는 state.notice 로 알린다. */
  async speak(
    answer: string,
    conversationId: string | undefined,
  ): Promise<void> {
    const text = answer.slice(0, MAX_TTS_INPUT_CHARS);
    if (this.#loading === text) return;
    // 답이 끝난 순간 화면을 떠났으면 멈출 버튼이 없는 곳에서 읽게 되므로 읽지 않는다.
    const left =
      this.#conversationId !== undefined &&
      this.#conversationId !== conversationId;
    if (this.#views === 0 || left) return;
    this.stop();
    this.#conversationId = conversationId;
    this.#loading = text;
    const controller = new AbortController();
    this.#controller = controller;
    const { signal } = controller;
    this.#set({ phase: "loading" });
    let notice = READ_FAILED_NOTICE;
    try {
      if (this.#cached?.text !== text) {
        const response = await this.#deps.fetch("/api/tts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text }),
          signal,
        });
        if (!response.ok) {
          const parsed = voiceErrorResponseSchema.safeParse(
            await response.json(),
          );
          if (parsed.data?.error === "daily_limit_exceeded")
            notice = VOICE_ERROR_MESSAGES.daily_limit_exceeded;
          throw new Error("tts failed");
        }
        const blob = await response.blob();
        if (signal.aborted) return;
        this.#forget();
        this.#cached = { text, url: this.#deps.createUrl(blob) };
      }
      const audio = this.#element();
      audio.src = this.#cached.url;
      await audio.play();
      if (signal.aborted) return;
      this.#unlocked = true;
      this.#loading = null;
      this.#set({ phase: "playing" });
    } catch (error) {
      if (signal.aborted) return;
      this.#loading = null;
      // 받은 음성은 남겨 두므로 "듣기"를 누르면 다시 요청하지 않고 재생한다.
      if (error instanceof Error && error.name === "NotAllowedError")
        notice = READ_BLOCKED_NOTICE;
      this.#set({ phase: "idle", notice });
    }
  }

  #element(): SpeakerAudio {
    if (this.#audio !== null) return this.#audio;
    const audio = this.#deps.createAudio();
    // 끝까지 재생했을 때도, 전화 수신처럼 밖에서 멈췄을 때도 pause 가 온다.
    for (const type of ["pause", "ended", "error"] as const) {
      audio.addEventListener(type, () => {
        if (this.state.phase !== "playing") return;
        this.#set(
          type === "error"
            ? { phase: "idle", notice: READ_FAILED_NOTICE }
            : SPEAKER_IDLE,
        );
      });
    }
    this.#audio = audio;
    return audio;
  }

  #forget(): void {
    if (this.#cached !== null) this.#deps.revokeUrl(this.#cached.url);
    this.#cached = null;
  }

  #set(state: SpeakerState): void {
    if (this.state === state) return;
    this.state = state;
    for (const listener of this.#listeners) listener();
  }
}

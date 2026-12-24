/** 앞에서부터 지원하는 첫 형식을 쓴다. 브라우저 이름으로 나누지 않는다. */
const CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

export function pickRecordingMimeType(
  isTypeSupported: (mimeType: string) => boolean,
): string | null {
  return CANDIDATES.find((type) => isTypeSupported(type)) ?? null;
}

export type VoiceBlock = "insecure" | "unsupported";

/** 이 브라우저에서 녹음할 수 없는 이유. 쓸 수 있으면 null. */
export function voiceBlockOf(env: {
  isSecureContext: boolean;
  hasMediaDevices: boolean;
  /** MediaRecorder 가 없으면 undefined. */
  isTypeSupported: ((mimeType: string) => boolean) | undefined;
}): VoiceBlock | null {
  // HTTPS 가 아니면 mediaDevices 도 없으므로 먼저 확인해야 이유를 바로 알려 줄 수 있다.
  if (!env.isSecureContext) return "insecure";
  if (!env.hasMediaDevices || env.isTypeSupported === undefined)
    return "unsupported";
  return pickRecordingMimeType(env.isTypeSupported) === null
    ? "unsupported"
    : null;
}

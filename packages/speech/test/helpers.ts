import { SpeechError } from "../src/types";

export const signal = () => new AbortController().signal;

export async function captureSpeechError(
  promise: Promise<unknown>,
): Promise<SpeechError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SpeechError) return error;
    throw error;
  }
  throw new Error("expected a SpeechError");
}

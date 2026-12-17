import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@jarvis/shared/env";
import {
  createAnthropicProvider,
  DEFAULT_ANTHROPIC_MODEL,
} from "./providers/anthropic";
import { createFakeProvider } from "./providers/fake";
import type { LlmProvider } from "./types";

let cached: LlmProvider | undefined;

/** env.LLM_PROVIDER 에 따라 공급자를 1회 만든다. API 키는 이 모듈에서만 읽는다. */
export function getProvider(): LlmProvider {
  if (cached !== undefined) return cached;
  if (env.LLM_PROVIDER === "fake") {
    cached = createFakeProvider();
    return cached;
  }
  if (env.ANTHROPIC_API_KEY === undefined) {
    // env 검증(superRefine)이 이미 막지만 타입상 한 번 더 확인한다. 값은 메시지에 넣지 않는다.
    throw new Error(
      "ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic",
    );
  }
  cached = createAnthropicProvider({
    // 재시도는 하지 않는다: SDK 가 조용히 재시도하면 429 가 첫 토큰 타임아웃으로 보이고 지연만 늘어난다.
    // timeout 은 streamWithTimeout(60초)을 거치지 않는 호출에 대한 이중 방어.
    client: new Anthropic({
      apiKey: env.ANTHROPIC_API_KEY,
      maxRetries: 0,
      timeout: 60_000,
    }),
    model: env.LLM_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
  });
  return cached;
}

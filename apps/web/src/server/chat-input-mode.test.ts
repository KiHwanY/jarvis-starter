import {
  createFakeProvider,
  type LlmProvider,
  SYSTEM_PROMPT,
  VOICE_PROMPT_SUFFIX,
} from "@jarvis/llm";
import { createRegistry } from "@jarvis/tools";
import { describe, expect, it } from "vitest";
import { type ChatRequest, chatRequestSchema } from "../lib/chat-types";
import { runChat } from "./chat";

/** 요청 1건을 끝까지 돌리고 LLM 에 넘어간 system 프롬프트를 돌려준다. */
async function systemFor(input: ChatRequest): Promise<string | undefined> {
  let system: string | undefined;
  const inner = createFakeProvider({ delayMs: 0 });
  const provider: LlmProvider = {
    name: "capturing",
    streamChat(messages, options) {
      system = options.system;
      return inner.streamChat(messages, options);
    },
  };
  const result = await runChat(input, new AbortController().signal, {
    userId: "u",
    limits: { requests: 10, tokens: 1000 },
    getProvider: () => provider,
    getTools: () => createRegistry([]),
    newTurnId: () => "turn-1",
    getConversation: async () => null,
    createConversation: async () => ({ id: "c" }),
    listMessages: async () => [{ role: "user", content: input.message }],
    addMessage: async () => ({ id: "m" }),
    saveAssistantTurn: async () => ({ id: "a" }),
    reserveRequest: async () => ({ ok: true }),
    addTokens: async () => {},
    now: () => new Date(),
    log: () => {},
  });
  if (result.type !== "stream") throw new Error("expected a stream");
  for await (const _ of result.events) {
    // 끝까지 소비
  }
  return system;
}

describe("inputMode", () => {
  it("keeps the system prompt unchanged without inputMode or for text", async () => {
    expect(await systemFor({ message: "안녕" })).toBe(SYSTEM_PROMPT);
    expect(await systemFor({ message: "안녕", inputMode: "text" })).toBe(
      SYSTEM_PROMPT,
    );
  });

  it("appends the voice rules for voice turns", async () => {
    expect(await systemFor({ message: "안녕", inputMode: "voice" })).toBe(
      `${SYSTEM_PROMPT}\n\n${VOICE_PROMPT_SUFFIX}`,
    );
  });

  it("rejects unknown modes", () => {
    expect(
      chatRequestSchema.safeParse({ message: "안녕", inputMode: "video" })
        .success,
    ).toBe(false);
  });
});

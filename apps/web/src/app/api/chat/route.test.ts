import { createFakeProvider, type LlmProvider } from "@jarvis/llm";
import { createRegistry } from "@jarvis/tools";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatDeps } from "../../../server/chat";

const state = vi.hoisted(() => ({ deps: undefined as unknown }));

vi.mock("../../../server/chat-deps", () => ({
  createChatDeps: () => state.deps,
}));

const { POST } = await import("./route");

const CONV_ID = "22222222-2222-4222-8222-222222222222";

function deps(
  provider: LlmProvider = createFakeProvider({ delayMs: 0 }),
): ChatDeps {
  return {
    userId: "u",
    limits: { requests: 10, tokens: 1000 },
    getProvider: () => provider,
    getTools: () => createRegistry([]),
    newTurnId: () => "turn-1",
    getConversation: async () => null,
    createConversation: async () => ({ id: CONV_ID }),
    listActions: async () => [],
    listMemories: async () => [],
    listMessages: async () => [{ role: "user", content: "안녕" }],
    addMessage: vi.fn(async () => ({ id: "m" })),
    saveAssistantTurn: vi.fn(async () => ({ id: "a", actions: [] })),
    reserveRequest: async () => ({ ok: true }),
    addTokens: async () => {},
    now: () => new Date(),
    log: () => {},
  };
}

function post(body: string): Request {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

beforeEach(() => {
  state.deps = deps();
});

describe("POST /api/chat", () => {
  it.each([
    ["not json", "{"],
    ["empty message", JSON.stringify({ message: "   " })],
    ["too long", JSON.stringify({ message: "x".repeat(4001) })],
    ["bad uuid", JSON.stringify({ conversationId: "nope", message: "hi" })],
  ])("returns 400 for %s", async (_name, body) => {
    const res = await POST(post(body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_request" });
  });

  it.each([
    "text/plain",
    "text/plain;application/json",
    "application/x-www-form-urlencoded",
  ])("returns 415 for %s without saving anything", async (type) => {
    const d = deps();
    state.deps = d;
    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": type },
        body: JSON.stringify({ message: "안녕" }),
      }),
    );
    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({ error: "unsupported_media" });
    expect(d.addMessage).not.toHaveBeenCalled();
  });

  it("returns 404 JSON for an unknown conversation", async () => {
    const res = await POST(
      post(JSON.stringify({ conversationId: CONV_ID, message: "hi" })),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("streams NDJSON lines meta → delta → done with no-store headers", async () => {
    const res = await POST(post(JSON.stringify({ message: "안녕" })));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe(
      "application/x-ndjson; charset=utf-8",
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    const lines = (await res.text())
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(lines[0]).toEqual({ type: "meta", conversationId: CONV_ID });
    expect(lines.slice(1, -1).every((l) => l.type === "delta")).toBe(true);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  it("never puts the upstream error text (e.g. an API key) in the stream", async () => {
    state.deps = deps({
      name: "broken",
      // biome-ignore lint/correctness/useYield: 바로 실패하는 provider
      async *streamChat() {
        throw new Error("invalid x-api-key sk-ant-qa-marker-7f3a9c1e5b2d4086");
      },
    });
    const res = await POST(post(JSON.stringify({ message: "안녕" })));
    const text = await res.text();
    expect(text).toContain('{"type":"error","code":"upstream"');
    expect(text).not.toContain("sk-ant-qa-marker");
  });

  it("aborts the provider when the client cancels the response body mid-stream", async () => {
    const seen: { signal?: AbortSignal } = {};
    const inner = createFakeProvider({ delayMs: 20, chunkSize: 1 });
    const d = deps({
      name: "capturing",
      streamChat(messages, opts) {
        seen.signal = opts.signal;
        return inner.streamChat(messages, opts);
      },
    });
    state.deps = d;
    const res = await POST(post(JSON.stringify({ message: "안녕" })));
    const reader = res.body?.getReader();
    if (reader === undefined) throw new Error("no body");
    const decoder = new TextDecoder();
    let received = "";
    while (!received.includes('"type":"delta"')) {
      const { value, done } = await reader.read();
      if (done) break;
      received += decoder.decode(value, { stream: true });
    }
    await reader.cancel();
    expect(seen.signal?.aborted).toBe(true);
    const roles = vi.mocked(d.addMessage).mock.calls.map(([m]) => m.role);
    expect(roles).not.toContain("assistant");
  });

  it("returns 500 without details when a pre-stream step throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const base = deps();
    state.deps = {
      ...base,
      reserveRequest: async () => {
        throw new Error(
          "connect ECONNREFUSED postgres://jarvis:jarvis@localhost",
        );
      },
    };
    const res = await POST(post(JSON.stringify({ message: "안녕" })));
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).toBe('{"error":"internal"}');
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).not.toContain("postgres://");
    expect(logged).not.toContain("ECONNREFUSED");
    errorSpy.mockRestore();
  });
});

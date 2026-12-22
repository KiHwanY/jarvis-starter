import { createFakeSttClient, createFakeTtsClient } from "@jarvis/speech";
import { expect, it, vi } from "vitest";
import type { VoiceDeps } from "../../../server/voice";

vi.mock("../../../server/voice-deps", () => ({
  createVoiceDeps: (): VoiceDeps => ({
    userId: "u",
    limits: { stt: { requests: 1, seconds: 1 }, ttsChars: 100 },
    getSttClient: createFakeSttClient,
    getTtsClient: createFakeTtsClient,
    reserveStt: async () => ({ ok: true }),
    addSttSeconds: async () => {},
    reserveTtsChars: async () => ({ ok: true }),
    now: () => new Date(),
    log: () => {},
  }),
}));

const { POST } = await import("./route");

it("POST /api/tts returns audio", async () => {
  const response = await POST(
    new Request("http://localhost/api/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "안녕" }),
    }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("audio/wav");
});

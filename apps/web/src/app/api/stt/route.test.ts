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

it("POST /api/stt returns the transcript", async () => {
  const response = await POST(
    new Request("http://localhost/api/stt", {
      method: "POST",
      headers: { "content-type": "audio/webm" },
      body: Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3),
    }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ text: "지금 몇 시야" });
});

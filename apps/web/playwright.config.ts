import { defineConfig, devices } from "@playwright/test";

/** 개발 서버(3000)와 운영 컨테이너(3100)가 쓰지 않는 포트. */
const PORT = 3211;

/**
 * 음성 화면 시험(Q10). 공급자는 모두 fake 로 고정하고 기존 서버를 재사용하지 않아 실제 키를 쓰지 않는다.
 * 같은 폴더에서 next dev 를 두 개 띄울 수 없으므로 개발 서버를 끄고 실행한다. DB 는 개발 DB 를 쓴다.
 */
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  // 음성 재생과 녹음 시간을 재므로 하나씩 실행한다.
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
    permissions: ["microphone"],
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    },
  },
  webServer: {
    command: `node_modules/.bin/next dev --hostname 127.0.0.1 --port ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      LLM_PROVIDER: "fake",
      WEB_SEARCH_PROVIDER: "fake",
      EMBEDDING_PROVIDER: "fake",
      STT_PROVIDER: "fake",
      TTS_PROVIDER: "fake",
      LLM_DAILY_REQUEST_LIMIT: "5000",
      LLM_DAILY_TOKEN_LIMIT: "5000000",
      VOICE_DAILY_STT_REQUEST_LIMIT: "5000",
      VOICE_DAILY_STT_SECOND_LIMIT: "500000",
      VOICE_DAILY_TTS_CHAR_LIMIT: "5000000",
    },
  },
});

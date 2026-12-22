import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// 단일 루트 .env.local 을 원본으로 사용한다(Q2). Next 는 apps/web 의 .env* 만 읽고 그 결과를 캐시하므로
// @next/env 의 loadEnvConfig 를 다시 부르면 무시된다. drizzle.config.ts 와 같은 방식으로 직접 읽는다.
// process.loadEnvFile 은 이미 설정된 환경변수를 덮어쓰지 않는다.
const rootEnvFile = fileURLToPath(new URL("../../.env.local", import.meta.url));
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

const nextConfig: NextConfig = {
  transpilePackages: [
    "@jarvis/db",
    "@jarvis/llm",
    "@jarvis/shared",
    "@jarvis/speech",
    "@jarvis/tools",
  ],
  experimental: {
    // next dev 가 AGENTS.md 에 "업그레이드 알림을 따르라"는 블록을 쓰지 않게 한다.
    // 업그레이드는 별도 작업으로만 한다(Q7).
    agentUpgrade: false,
  },
};

export default nextConfig;

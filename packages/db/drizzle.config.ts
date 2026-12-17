import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "@jarvis/shared/env.schema";
import { defineConfig } from "drizzle-kit";

// 단일 루트 .env.local 을 원본으로 사용한다(Q2). 이미 설정된 환경변수는 덮어쓰지 않는다.
const rootEnvFile = fileURLToPath(new URL("../../.env.local", import.meta.url));
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

const env = parseEnv(process.env);

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./migrations",
  dbCredentials: { url: env.DATABASE_URL },
  strict: true,
});

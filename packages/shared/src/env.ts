import "server-only";
import { parseEnv, type ServerEnv } from "./env.schema";

/** 검증된 서버 환경변수. 모듈 로드 시 1회 검증하며, 실패하면 import 시점에 즉시 throw 한다. */
export const env: ServerEnv = parseEnv(process.env);

export type { ServerEnv } from "./env.schema";

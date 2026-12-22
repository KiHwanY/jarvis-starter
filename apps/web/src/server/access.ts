import { isLocalHost, isTrustedOrigin } from "./trusted-origin";

/** local: 이 컴퓨터에서만. tailnet: 정해진 주소와 Tailscale 계정 1개만. */
export type AccessConfig =
  { mode: "local" } | { mode: "tailnet"; origin: string; login: string };

export type AccessResult =
  { ok: true } | { ok: false; reason: "host" | "login" | "origin" };

const READ_METHODS = new Set(["GET", "HEAD"]);

/** 두 값은 env 검증이 함께 있거나 함께 없게 한다. 하나만 있으면 여는 대신 멈춘다. */
export function toAccessConfig(env: {
  APP_ORIGIN?: string | undefined;
  APP_ALLOWED_LOGIN?: string | undefined;
}): AccessConfig {
  const { APP_ORIGIN: origin, APP_ALLOWED_LOGIN: login } = env;
  if (origin === undefined && login === undefined) return { mode: "local" };
  if (origin === undefined || login === undefined) {
    throw new Error("APP_ORIGIN and APP_ALLOWED_LOGIN must be set together");
  }
  return { mode: "tailnet", origin, login };
}

/**
 * 화면·API·정적 파일의 모든 요청을 받을지 정한다.
 * tailnet 의 로그인 헤더는 Tailscale Serve 가 넣고, 밖에서 온 같은 헤더는 Serve 가 지운다.
 */
export function checkAccess(
  req: { method: string; pathname: string; headers: Headers },
  config: AccessConfig,
): AccessResult {
  const { method, pathname, headers } = req;
  const host = headers.get("host");
  const isRead = READ_METHODS.has(method);

  if (config.mode === "local") {
    if (!isLocalHost(host)) return { ok: false, reason: "host" };
    // Origin 이 없는 요청은 브라우저가 다른 사이트에서 보낸 것이 아니다(curl 등).
    if (!isRead && headers.has("origin") && !isTrustedOrigin(headers)) {
      return { ok: false, reason: "origin" };
    }
    return { ok: true };
  }

  // 컨테이너 안의 상태 확인용. DB 가 연결되는지만 답한다.
  if (method === "GET" && pathname === "/api/health" && isLocalHost(host)) {
    return { ok: true };
  }
  if (host?.toLowerCase() !== new URL(config.origin).host) {
    return { ok: false, reason: "host" };
  }
  const login = headers.get("tailscale-user-login");
  if (login?.toLowerCase() !== config.login.toLowerCase()) {
    return { ok: false, reason: "login" };
  }
  if (!isRead && !isTrustedOrigin(headers, config.origin)) {
    return { ok: false, reason: "origin" };
  }
  return { ok: true };
}

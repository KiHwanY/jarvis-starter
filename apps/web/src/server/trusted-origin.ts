/** 로그인이 없는 동안은 이 컴퓨터에서 연 화면만 허용한다. 배포할 때 설정으로 바꾼다. */
const ALLOWED_HOSTNAMES = new Set(["localhost", "127.0.0.1"]);

/**
 * 우리 화면에서 보낸 요청인지. Origin 이 있어야 하고 그 호스트·포트가 Host 헤더와 같아야 한다.
 * 호스트 이름 제한은 공격자 도메인을 127.0.0.1 로 연결하는 DNS 리바인딩을 막는다.
 */
export function isTrustedOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  const host = headers.get("host");
  if (origin === null || host === null || !URL.canParse(origin)) return false;
  const url = new URL(origin);
  return ALLOWED_HOSTNAMES.has(url.hostname) && url.host === host.toLowerCase();
}

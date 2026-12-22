/** 배포 주소를 정하지 않은 동안은 이 컴퓨터에서 연 화면만 허용한다. */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

/** Host 헤더가 이 컴퓨터를 가리키는지. 공격자 도메인을 127.0.0.1 로 연결하는 DNS 리바인딩을 막는다. */
export function isLocalHost(host: string | null): host is string {
  return host !== null && LOCAL_HOST.test(host);
}

/**
 * 우리 화면에서 보낸 요청인지. Origin 이 반드시 있어야 한다.
 * 배포 주소(appOrigin)가 있으면 Origin 이 그 주소여야 하고, 없으면 이 컴퓨터의 같은 호스트·포트여야 한다.
 */
export function isTrustedOrigin(
  headers: Headers,
  appOrigin?: string | undefined,
): boolean {
  const origin = headers.get("origin");
  const host = headers.get("host");
  if (origin === null || host === null || !URL.canParse(origin)) return false;
  if (appOrigin !== undefined) {
    return (
      origin === appOrigin && host.toLowerCase() === new URL(appOrigin).host
    );
  }
  return isLocalHost(host) && new URL(origin).host === host.toLowerCase();
}

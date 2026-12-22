/**
 * Content-Type 이 application/json 인지. 다른 사이트가 사전 요청(CORS preflight) 없이
 * text/plain 등으로 API 를 부르는 것도 이 검사로 막는다.
 */
export function isJsonRequest(request: Request): boolean {
  const type = request.headers.get("content-type")?.split(";", 1)[0];
  return type?.trim().toLowerCase() === "application/json";
}

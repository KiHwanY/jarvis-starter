/** 사용량 함수 입력 검증(순수). 한도는 양의 정수, 토큰 수는 0 이상의 정수여야 한다. */
export function assertUsageLimits(limits: {
  requests: number;
  tokens: number;
}): void {
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new RangeError(`usage limit "${name}" must be a positive integer`);
    }
  }
}

export function assertTokenCount(tokens: number): void {
  if (!Number.isInteger(tokens) || tokens < 0) {
    throw new RangeError("token count must be a non-negative integer");
  }
}

/** 사용량 함수 입력 검증(순수). 한도는 양의 정수, 사용량은 0 이상의 정수여야 한다. */
export function assertPositiveInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
}

export function assertNonNegativeInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer`);
  }
}

export function assertUsageLimits(limits: {
  requests: number;
  tokens: number;
}): void {
  for (const [name, value] of Object.entries(limits)) {
    assertPositiveInteger(`usage limit "${name}"`, value);
  }
}

export function assertTokenCount(tokens: number): void {
  assertNonNegativeInteger("token count", tokens);
}

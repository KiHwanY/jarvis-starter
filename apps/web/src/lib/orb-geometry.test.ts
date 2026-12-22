import { describe, expect, it } from "vitest";
import { createOrbGeometry, FLOATS_PER_VERTEX, KIND } from "./orb-geometry";

const { points, links } = createOrbGeometry(() => 0.5);

function vertices(data: Float32Array): number[][] {
  return Array.from({ length: data.length / FLOATS_PER_VERTEX }, (_, i) =>
    Array.from(
      data.subarray(i * FLOATS_PER_VERTEX, (i + 1) * FLOATS_PER_VERTEX),
    ),
  );
}

describe("createOrbGeometry", () => {
  it("정점이 잘리지 않고 모두 유한한 숫자다", () => {
    expect(points.length % FLOATS_PER_VERTEX).toBe(0);
    expect(points.every(Number.isFinite)).toBe(true);
    expect(links.every(Number.isFinite)).toBe(true);
  });

  it("껍질의 점은 반지름 1인 구 위에 있다", () => {
    const shell = vertices(points).filter((v) => v[3] === KIND.shell);
    expect(shell.length).toBeGreaterThan(5000);
    for (const [x = 0, y = 0, z = 0] of shell)
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 4);
  });

  it("선은 같은 난수를 가진 양 끝(0, 1) 두 정점으로 이뤄진다", () => {
    const ends = vertices(links);
    expect(ends.length).toBeGreaterThan(0);
    expect(ends.length % 2).toBe(0);
    ends.forEach((v, i) => {
      expect(v[3]).toBe(KIND.link);
      expect(v[5]).toBe(i % 2);
    });
  });
});

/** 정점 하나: 위치 3 + 종류, 난수(0~1), 크기 */
export const FLOATS_PER_VERTEX = 6;

/** 셰이더(orb-renderer.ts)의 분기와 같은 값이어야 한다. */
export const KIND = { shell: 0, ring: 1, core: 2, link: 3 } as const;

const SHELL = 5200;
const RING = 1500;
const CORE = 1400;
const MERIDIANS = 12;
const PARALLELS = 9;
const POINTS_PER_CIRCLE = 150;
const NODES = 260;
const LINK_DISTANCE = 0.3;
const LINK_RADIUS = 0.8;

type Vec3 = [number, number, number];

/** 구 표면에 고르게 퍼진 점(피보나치 구) */
function onSphere(index: number, count: number): Vec3 {
  const y = 1 - (2 * (index + 0.5)) / count;
  const r = Math.sqrt(1 - y * y);
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(angle) * r, y, Math.sin(angle) * r];
}

export interface OrbGeometry {
  points: Float32Array;
  /** 두 정점이 선 하나. 크기 자리에 선 위의 위치(0 또는 1)를 넣는다. */
  links: Float32Array;
}

export function createOrbGeometry(
  random: () => number = Math.random,
): OrbGeometry {
  const points: number[] = [];
  const add = (p: Vec3, kind: number, size: number) =>
    points.push(...p, kind, random(), size);

  for (let i = 0; i < SHELL; i++)
    add(onSphere(i, SHELL), KIND.shell, 0.7 + random() * 0.9);

  // 지구본 같은 경선·위선
  for (let i = 0; i < POINTS_PER_CIRCLE; i++) {
    const a = (i / POINTS_PER_CIRCLE) * Math.PI * 2;
    for (let m = 0; m < MERIDIANS / 2; m++) {
      const b = (m / MERIDIANS) * Math.PI * 2;
      const r = Math.cos(a);
      add([r * Math.cos(b), Math.sin(a), r * Math.sin(b)], KIND.shell, 1.1);
    }
    for (let n = 1; n < PARALLELS; n++) {
      const y = Math.cos((n / PARALLELS) * Math.PI);
      const r = Math.sqrt(1 - y * y);
      add([r * Math.cos(a), y, r * Math.sin(a)], KIND.shell, 1.1);
    }
  }
  for (let i = 0; i < RING; i++) {
    const a = random() * Math.PI * 2;
    const r = 1.3 + random() ** 2 * 0.28;
    const y = (random() - 0.5) * 0.03;
    add([Math.cos(a) * r, y, Math.sin(a) * r], KIND.ring, 0.6 + random());
  }
  for (let i = 0; i < CORE; i++) {
    const r = 0.42 * random() ** 0.7;
    const [x, y, z] = onSphere(i, CORE);
    add([x * r, y * r, z * r], KIND.core, 0.8 + random());
  }

  const links: number[] = [];
  const nodes = Array.from({ length: NODES }, (_, i) => onSphere(i, NODES));
  nodes.forEach((from, i) => {
    for (const to of nodes.slice(i + 1)) {
      const gap = Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]);
      if (gap > LINK_DISTANCE) continue;
      const seed = random();
      for (const [end, p] of [from, to].entries())
        links.push(...p.map((v) => v * LINK_RADIUS), KIND.link, seed, end);
    }
  });
  return { points: new Float32Array(points), links: new Float32Array(links) };
}

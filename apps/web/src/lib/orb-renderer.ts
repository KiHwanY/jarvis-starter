import { createOrbGeometry, FLOATS_PER_VERTEX } from "./orb-geometry";

const VERTEX_SHADER = `
attribute vec3 a_position;
attribute vec3 a_meta; // 종류, 난수, 크기(선은 양 끝 위치)
uniform float u_time;
uniform float u_boot;   // 0 흩어짐 → 1 조립됨
uniform float u_energy; // 0 대기 → 1 답을 만드는 중
uniform float u_spin;
uniform float u_pixel;
uniform vec2 u_tilt;
varying vec3 v_color;
varying float v_alpha;
varying float v_end;
varying float v_seed;

mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

void main() {
  float kind = a_meta.x;
  float seed = a_meta.y;
  bool ring = kind > 0.5 && kind < 1.5;
  bool core = kind > 1.5 && kind < 2.5;
  bool link = kind > 2.5;
  vec3 p = a_position;

  float wave = sin(p.x * 4.0 + u_time * 1.3) + sin(p.y * 5.0 - u_time * 1.7)
    + sin(p.z * 4.5 + u_time * 1.1);
  float noise = sin(p.x * 13.0 - u_time * 4.0) * sin(p.y * 11.0 + u_time * 5.0);
  if (!ring) p *= 1.0 + wave * (0.022 + 0.05 * u_energy) + noise * 0.1 * u_energy;
  if (core) p *= 1.0 + 0.14 * sin(u_time * 2.2) + 0.35 * u_energy;

  if (ring) {
    p.xz = turn(-u_spin * 1.6 - seed) * p.xz;
    p.y += 0.03 * sin(atan(p.z, p.x) * 6.0 + u_time * 2.0) * (1.0 + 3.0 * u_energy);
    p.xy = turn(0.42) * p.xy;
  } else {
    p.xz = turn(core ? -u_spin * 2.0 : u_spin) * p.xz;
    p.xy = turn(0.22) * p.xy;
  }

  // 입자마다 조금씩 늦게, 소용돌이치며 모여든다.
  float arrive = smoothstep(seed * 0.55, seed * 0.55 + 0.45, u_boot);
  p *= mix(3.2 + seed * 2.0, 1.0, arrive);
  p.xz = turn((1.0 - arrive) * 4.0) * p.xz;

  p.yz = turn(0.3 + u_tilt.y) * p.yz;
  p.xz = turn(u_tilt.x) * p.xz;

  float depth = 1.0 / (3.2 - p.z);
  gl_Position = vec4(p.xy * depth * 1.42, 0.0, 1.0);

  // 위아래로 훑는 스캔 띠
  float scan = exp(-260.0 * pow(a_position.y - sin(u_time * 0.9) * 1.1, 2.0));
  float front = smoothstep(-1.1, 1.1, p.z);
  vec3 cyan = mix(vec3(0.10, 0.50, 0.95), vec3(0.45, 0.90, 1.0), front);
  v_color = mix(cyan, vec3(0.90, 0.99, 1.0), clamp(scan + max(wave, 0.0) * 0.12, 0.0, 1.0));
  v_alpha = mix(0.10, 0.62, front) + scan * 0.3;
  if (ring || seed > 0.955) v_color = mix(vec3(1.0, 0.66, 0.22), vec3(1.0, 0.92, 0.7), seed);
  if (core) { v_color = mix(vec3(0.35, 0.85, 1.0), vec3(1.0), seed); v_alpha = 0.32; }
  if (link) v_alpha = mix(0.05, 0.30, front);
  v_alpha *= arrive * (1.0 + 0.5 * u_energy);
  v_end = link ? a_meta.z : -1.0;
  v_seed = seed;
  gl_PointSize = max(1.5, a_meta.z * u_pixel * depth * (1.0 + scan * 0.5 + 0.4 * u_energy));
}`;

const FRAGMENT_SHADER = `
precision highp float; // 정점 셰이더와 함께 쓰는 uniform 의 정밀도가 같아야 한다.
uniform float u_time;
uniform float u_energy;
uniform float u_line;
varying vec3 v_color;
varying float v_alpha;
varying float v_end;
varying float v_seed;

void main() {
  float a = v_alpha;
  vec3 color = v_color;
  if (u_line > 0.5) {
    // 신경망처럼 선을 따라 빛 알갱이가 흐른다.
    float at = fract(u_time * (0.25 + 0.5 * u_energy) + v_seed * 7.0) * 1.6 - 0.3;
    float spark = exp(-40.0 * (v_end - at) * (v_end - at));
    a += spark * v_alpha * 3.0;
    color = mix(color, vec3(1.0), spark);
  } else {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    a *= pow(max(0.0, 1.0 - d), 1.6);
  }
  gl_FragColor = vec4(color * a, a);
}`;

const UNIFORMS = [
  "u_time",
  "u_boot",
  "u_energy",
  "u_spin",
  "u_pixel",
  "u_tilt",
  "u_line",
] as const;

export interface OrbState {
  time: number;
  boot: number;
  energy: number;
  spin: number;
  tilt: readonly [number, number];
}

export interface OrbRenderer {
  render(state: OrbState): void;
  dispose(): void;
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

/** 입자 구체를 그리는 WebGL 렌더러. 쓸 수 없는 환경이면 null. */
export function createOrbRenderer(
  canvas: HTMLCanvasElement,
): OrbRenderer | null {
  const gl = canvas.getContext("webgl", { antialias: false, depth: false });
  if (!gl) return null;
  const program = gl.createProgram();
  const shaders = [
    compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER),
    compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER),
  ];
  for (const shader of shaders) if (shader) gl.attachShader(program, shader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("orb shader:", gl.getProgramInfoLog(program));
    return null;
  }

  const { points, links } = createOrbGeometry();
  const upload = (data: Float32Array<ArrayBufferLike>) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { buffer, count: data.length / FLOATS_PER_VERTEX };
  };
  const pointMesh = upload(points);
  const linkMesh = upload(links);
  const uniform = Object.fromEntries(
    UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
  ) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  const attributes = ["a_position", "a_meta"].map((name) =>
    gl.getAttribLocation(program, name),
  );

  const drawMesh = (mesh: ReturnType<typeof upload>, mode: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    attributes.forEach((location, i) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        3,
        gl.FLOAT,
        false,
        FLOATS_PER_VERTEX * 4,
        i * 12,
      );
    });
    gl.uniform1f(uniform.u_line, mode === gl.LINES ? 1 : 0);
    gl.drawArrays(mode, 0, mesh.count);
  };

  return {
    render({ time, boot, energy, spin, tilt }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      // biome-ignore lint/correctness/useHookAtTopLevel: WebGL 함수이며 React 훅이 아니다.
      gl.useProgram(program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform1f(uniform.u_time, time);
      gl.uniform1f(uniform.u_boot, boot);
      gl.uniform1f(uniform.u_energy, energy);
      gl.uniform1f(uniform.u_spin, spin);
      gl.uniform1f(uniform.u_pixel, canvas.width * 0.028);
      gl.uniform2f(uniform.u_tilt, tilt[0], tilt[1]);
      drawMesh(linkMesh, gl.LINES);
      drawMesh(pointMesh, gl.POINTS);
    },
    dispose() {
      gl.deleteBuffer(pointMesh.buffer);
      gl.deleteBuffer(linkMesh.buffer);
      for (const shader of shaders) gl.deleteShader(shader);
      gl.deleteProgram(program);
    },
  };
}

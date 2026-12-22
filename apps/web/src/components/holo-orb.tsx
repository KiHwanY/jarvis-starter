"use client";

import { useEffect, useRef, useState } from "react";
import { createOrbRenderer } from "../lib/orb-renderer";
import { ArcReactor } from "./arc-reactor";
import styles from "./holo-orb.module.css";

const BOOT_SECONDS = 2.4;
const MAX_PIXEL_RATIO = 1.5;
/** 120Hz 화면에서도 초당 60장까지만 그린다(간격이 조금 짧게 와도 거르지 않게 16.7 보다 작게). */
const MIN_FRAME_MS = 14;

interface HoloOrbProps {
  /** stage: 첫 화면 가운데. ambient: 대화 글 뒤의 은은한 배경. */
  variant: "stage" | "ambient";
  /** 답을 만드는 중이면 빠르게 돌며 요동친다. */
  active?: boolean;
}

/** 입자로 된 3D 홀로그램 구체(장식). WebGL 을 못 쓰면 평면 리액터를 보여준다. */
export function HoloOrb({ variant, active = false }: HoloOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef(active);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createOrbRenderer(canvas);
    if (!renderer) {
      setUnsupported(true);
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const state = {
      time: 0,
      // 흩어졌다 모이는 연출은 첫 화면에서만 한다. 대화 중에는 화면이 새로 만들어질 때마다 반복된다.
      boot: reduced.matches || variant === "ambient" ? 1 : 0,
      energy: 0,
      spin: 0,
      tilt: [0, 0] as [number, number],
    };
    const target: [number, number] = [0, 0];
    let request = 0;
    let last = 0;

    const step = (now: number) => {
      request = requestAnimationFrame(step);
      if (now - last < MIN_FRAME_MS) return;
      // 다른 탭에 있다가 돌아왔을 때 한꺼번에 건너뛰지 않게 한다.
      const delta = Math.min((now - last) / 1000, 0.1);
      last = now;
      const ease = 1 - Math.exp(-delta * 4);
      state.time += delta;
      state.boot = Math.min(1, state.boot + delta / BOOT_SECONDS);
      state.energy += ((activeRef.current ? 1 : 0) - state.energy) * ease;
      state.spin += delta * (0.22 + state.energy * 1.5);
      state.tilt[0] += (target[0] - state.tilt[0]) * ease;
      state.tilt[1] += (target[1] - state.tilt[1]) * ease;
      renderer.render(state);
    };
    const start = () => {
      cancelAnimationFrame(request);
      if (reduced.matches) {
        state.boot = 1;
        renderer.render(state);
      } else request = requestAnimationFrame(step);
    };
    const observer = new ResizeObserver(() => {
      const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
      canvas.width = canvas.clientWidth * ratio;
      canvas.height = canvas.clientHeight * ratio;
      renderer.render(state);
    });
    const track = (event: PointerEvent) => {
      target[0] = (event.clientX / window.innerWidth - 0.5) * 1.6;
      target[1] = (event.clientY / window.innerHeight - 0.5) * 1.1;
    };

    // GPU 가 재설정되면 그림이 사라지므로 평면 리액터로 바꾼다.
    const lose = () => setUnsupported(true);

    canvas.addEventListener("webglcontextlost", lose);
    observer.observe(canvas);
    start();
    window.addEventListener("pointermove", track, { passive: true });
    reduced.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(request);
      canvas.removeEventListener("webglcontextlost", lose);
      observer.disconnect();
      window.removeEventListener("pointermove", track);
      reduced.removeEventListener("change", start);
      renderer.dispose();
    };
  }, [variant]);

  if (unsupported)
    return variant === "stage" ? <ArcReactor size="large" /> : null;
  return (
    <div
      className={styles.orb}
      data-variant={variant}
      data-active={active}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} />
    </div>
  );
}

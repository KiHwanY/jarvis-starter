import { type RefObject, useEffect } from "react";

const FRAME_MS = 1000 / 30;

export interface Frame {
  time: number;
  /** 움직임을 줄이는 설정이면 false. 한 장만 그리고 멈춘다. */
  moving: boolean;
  /** 캔버스 왼쪽 위를 기준으로 한 마우스 위치. 아직 움직이지 않았으면 null. */
  pointer: { x: number; y: number } | null;
}

export type DrawFrame = (frame: Frame) => void;

/** 크기가 정해질 때마다 불려 장면을 새로 만들고, 한 장을 그리는 함수를 돌려준다. */
export type CreateScene = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) => DrawFrame;

/** 장식용 캔버스를 초당 30장으로 그린다. createScene 은 컴포넌트 밖에 둔 함수여야 한다. */
export function useCanvasScene(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  createScene: CreateScene,
) {
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let draw: DrawFrame | undefined;
    let pointer: Frame["pointer"] = null;
    let request = 0;
    let last = 0;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio, 2);
      const { clientWidth, clientHeight } = canvas;
      canvas.width = clientWidth * ratio;
      canvas.height = clientHeight * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw = createScene(ctx, clientWidth, clientHeight);
      draw({ time: performance.now(), moving: !reduced.matches, pointer });
    };
    const step = (time: number) => {
      request = requestAnimationFrame(step);
      if (time - last < FRAME_MS) return;
      last = time;
      draw?.({ time, moving: true, pointer });
    };
    const start = () => {
      cancelAnimationFrame(request);
      if (!reduced.matches) request = requestAnimationFrame(step);
    };
    const track = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    start();
    window.addEventListener("pointermove", track, { passive: true });
    reduced.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      window.removeEventListener("pointermove", track);
      reduced.removeEventListener("change", start);
    };
  }, [canvasRef, createScene]);
}

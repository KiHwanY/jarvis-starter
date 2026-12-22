"use client";

import { useRef } from "react";
import styles from "./hud-backdrop.module.css";
import { type CreateScene, useCanvasScene } from "./use-canvas-scene";

const LINK_DISTANCE = 130;
const POINTER_DISTANCE = 210;
/** 화면이 커도 이 수를 넘기지 않는다(입자끼리 비교하는 비용이 제곱으로 는다). */
const MAX_PARTICLES = 80;
const AREA_PER_PARTICLE = 13_000;

const createParticles: CreateScene = (ctx, width, height) => {
  const count = Math.min(
    MAX_PARTICLES,
    Math.round((width * height) / AREA_PER_PARTICLE),
  );
  const particles = Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.6,
    vy: (Math.random() - 0.5) * 0.6,
    r: 0.7 + Math.random() * 1.5,
  }));

  const link = (
    from: { x: number; y: number },
    to: { x: number; y: number },
    reach: number,
    strength: number,
  ) => {
    const distance = Math.hypot(from.x - to.x, from.y - to.y);
    if (distance > reach) return;
    ctx.globalAlpha = strength * (1 - distance / reach);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  return ({ moving, pointer }) => {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "rgb(160 230 255)";
    ctx.strokeStyle = "rgb(94 214 255)";
    ctx.lineWidth = 0.7;
    particles.forEach((p, i) => {
      if (moving) {
        p.x = (p.x + p.vx + width) % width;
        p.y = (p.y + p.vy + height) % height;
      }
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      for (const q of particles.slice(i + 1)) link(p, q, LINK_DISTANCE, 0.28);
      // 가까운 입자는 마우스와도 이어진다.
      if (pointer) link(p, pointer, POINTER_DISTANCE, 0.6);
    });
  };
};

/** 모든 화면 뒤에 깔리는 오로라, 원근 격자 바닥, 입자, 훑는 빛. 클릭을 가로채지 않는다. */
export function HudBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useCanvasScene(canvasRef, createParticles);
  return (
    <div className={styles.backdrop} aria-hidden="true">
      <div className={styles.aurora} />
      <div className={styles.floor}>
        <div className={styles.grid} />
      </div>
      <canvas ref={canvasRef} className={styles.canvas} />
      <div className={styles.scan} />
    </div>
  );
}

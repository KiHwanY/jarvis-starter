"use client";

import { useRef } from "react";
import styles from "./hud-halo.module.css";
import { type CreateScene, useCanvasScene } from "./use-canvas-scene";

const SPARKS = 90;
const BOLT_LIFE_MS = 420;
const BOLT_EVERY_MS = 700;

interface Point {
  x: number;
  y: number;
}

interface Bolt {
  points: Point[];
  born: number;
}

function createSpark(size: number) {
  return {
    angle: Math.random() * Math.PI * 2,
    radius: size * (0.2 + Math.random() * 0.27),
    speed: (0.004 + Math.random() * 0.014) * (Math.random() < 0.25 ? -1 : 1),
    flatten: 0.55 + Math.random() * 0.45,
    tilt: Math.random() * Math.PI,
    width: 0.8 + Math.random() * 1.6,
    gold: Math.random() < 0.14,
  };
}

/** 리액터 가장자리에서 바깥 고리까지 지그재그로 뻗는 전류 */
function createBolt(size: number, born: number): Bolt {
  const angle = Math.random() * Math.PI * 2;
  const steps = 9;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const radius = size * (0.15 + (0.3 * i) / steps);
    const bend =
      i === 0 ? angle : angle + (Math.random() - 0.5) * 0.24 + i * 0.03;
    return {
      x: size / 2 + Math.cos(bend) * radius,
      y: size / 2 + Math.sin(bend) * radius,
    };
  });
  return { points, born };
}

const createEnergy: CreateScene = (ctx, size) => {
  const sparks = Array.from({ length: SPARKS }, () => createSpark(size));
  let bolts: Bolt[] = [];
  let nextBolt = 0;

  return ({ time, moving }) => {
    ctx.clearRect(0, 0, size, size);
    ctx.lineCap = "round";
    for (const s of sparks) {
      if (moving) s.angle += s.speed;
      ctx.strokeStyle = s.gold ? "rgb(255 198 92)" : "rgb(140 226 255)";
      ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(s.angle * 2));
      ctx.lineWidth = s.width;
      ctx.beginPath();
      // 지나온 길을 짧은 꼬리로 남긴다.
      const tail = s.angle - Math.sign(s.speed) * 0.16;
      ctx.ellipse(
        size / 2,
        size / 2,
        s.radius,
        s.radius * s.flatten,
        s.tilt,
        Math.min(tail, s.angle),
        Math.max(tail, s.angle),
      );
      ctx.stroke();
    }
    if (!moving) return;
    if (time > nextBolt) {
      bolts.push(createBolt(size, time));
      nextBolt = time + BOLT_EVERY_MS * (0.6 + Math.random());
    }
    bolts = bolts.filter((b) => time - b.born < BOLT_LIFE_MS);
    for (const { points, born } of bolts) {
      const fade = 1 - (time - born) / BOLT_LIFE_MS;
      ctx.beginPath();
      for (const p of points) ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = "rgb(94 214 255)";
      ctx.globalAlpha = 0.28 * fade;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = "rgb(225 248 255)";
      ctx.globalAlpha = 0.9 * fade;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  };
};

/** 리액터를 도는 불꽃과 전류(장식). */
export function HudEnergy() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useCanvasScene(canvasRef, createEnergy);
  return <canvas ref={canvasRef} className={styles.energy} />;
}

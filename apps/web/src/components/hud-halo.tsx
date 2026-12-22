"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { HudEnergy } from "./hud-energy";
import styles from "./hud-halo.module.css";

/** 마우스가 화면 끝에 있을 때의 기울기(도) */
const MAX_TILT = 16;

/**
 * 큰 리액터를 감싸는 입체 HUD. 고리·레이더·전류가 돌고 마우스를 따라 기울어진다. 장식 전용.
 */
export function HudHalo({ children }: { children: ReactNode }) {
  const haloRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // 기울기는 CSS 변수로만 바꿔 화면을 다시 렌더링하지 않는다.
    const tilt = (event: PointerEvent) => {
      const style = haloRef.current?.style;
      const x = event.clientX / window.innerWidth - 0.5;
      const y = event.clientY / window.innerHeight - 0.5;
      style?.setProperty("--tilt-x", `${-y * 2 * MAX_TILT}deg`);
      style?.setProperty("--tilt-y", `${x * 2 * MAX_TILT}deg`);
    };
    window.addEventListener("pointermove", tilt, { passive: true });
    return () => window.removeEventListener("pointermove", tilt);
  }, []);

  return (
    <div ref={haloRef} className={styles.halo} aria-hidden="true">
      <div className={styles.pulse} />
      <div className={styles.pulse} />
      <div className={styles.pulse} />
      <div className={styles.sweep} />
      <div className={styles.gyro}>
        <div />
        <div />
        <div />
      </div>
      <HudEnergy />
      <svg
        className={styles.rings}
        viewBox="0 0 400 400"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <g className={styles.far}>
          <circle
            cx="200"
            cy="200"
            r="192"
            strokeWidth="1.5"
            pathLength="100"
            strokeDasharray="22 3 5 3 14 53"
          />
          <circle cx="200" cy="8" r="4" className={styles.dot} />
          <circle cx="8" cy="200" r="2.5" className={styles.dot} />
        </g>
        <g className={styles.scale}>
          <circle
            cx="200"
            cy="200"
            r="178"
            strokeWidth="9"
            pathLength="360"
            strokeDasharray="0.5 4.5"
            opacity="0.45"
          />
          <circle
            cx="200"
            cy="200"
            r="174"
            strokeWidth="16"
            pathLength="360"
            strokeDasharray="0.8 29.2"
            opacity="0.7"
          />
        </g>
        <g className={styles.near}>
          <circle
            cx="200"
            cy="200"
            r="156"
            strokeWidth="5"
            pathLength="100"
            strokeDasharray="9 2 9 30 9 2 9 30"
            opacity="0.55"
          />
          <circle
            cx="200"
            cy="200"
            r="147"
            strokeWidth="1"
            strokeDasharray="2 6"
            opacity="0.6"
          />
          <circle
            cx="200"
            cy="44"
            r="4"
            className={`${styles.dot} ${styles.gold}`}
          />
        </g>
        <path
          className={styles.cross}
          d="M0 200H26M374 200H400M200 0V26M200 374V400"
          strokeWidth="1.5"
        />
      </svg>
      <div className={styles.center}>{children}</div>
    </div>
  );
}

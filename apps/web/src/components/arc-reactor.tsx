import styles from "./arc-reactor.module.css";

interface ArcReactorProps {
  size: "small" | "large";
  /** 답을 만드는 중이면 빠르게 돌고 밝아진다. */
  active?: boolean;
}

/** 자비스 상징. 장식이라 스크린 리더에는 숨긴다(상태는 옆의 글자로 알린다). */
export function ArcReactor({ size, active = false }: ArcReactorProps) {
  return (
    <div className={styles.reactor} data-size={size} data-active={active}>
      <svg
        viewBox="0 0 200 200"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <g className={styles.outer}>
          <circle cx="100" cy="100" r="95" strokeWidth="1" opacity="0.35" />
          <circle
            cx="100"
            cy="100"
            r="90"
            strokeWidth="6"
            pathLength="120"
            strokeDasharray="0.35 1.65"
            opacity="0.6"
          />
        </g>
        <g className={styles.middle}>
          <circle
            cx="100"
            cy="100"
            r="78"
            strokeWidth="3"
            pathLength="100"
            strokeDasharray="38 6 12 6 30 8"
          />
          <circle cx="100" cy="100" r="71" strokeWidth="1" opacity="0.4" />
        </g>
        <g className={styles.inner}>
          <circle
            cx="100"
            cy="100"
            r="55"
            strokeWidth="15"
            pathLength="100"
            strokeDasharray="7.6 2.4"
            opacity="0.75"
          />
          <circle cx="100" cy="100" r="43" strokeWidth="1.5" />
        </g>
        <g className={styles.core}>
          <circle cx="100" cy="100" r="31" strokeWidth="2" />
          <circle cx="100" cy="100" r="24" className={styles.fill} />
        </g>
      </svg>
    </div>
  );
}

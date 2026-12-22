"use client";

import { USER_TIME_ZONE } from "@jarvis/shared/time";
import { useEffect, useState } from "react";
import styles from "./chat-view.module.css";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: USER_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: USER_TIME_ZONE,
  month: "long",
  day: "numeric",
  weekday: "short",
});

/** 한국 날짜와 시각. 서버가 그린 시각과 달라지지 않게 화면에 뜬 뒤부터 표시한다. */
export function HudClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className={styles.clock} aria-hidden="true">
      {now !== null && (
        <>
          <span className={styles.date}>{dateFormat.format(now)}</span>
          {timeFormat.format(now)}
        </>
      )}
    </span>
  );
}

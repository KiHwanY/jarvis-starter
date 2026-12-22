"use client";

import { useEffect } from "react";
import { isAddressOnly } from "../lib/history-mark";

/** 뒤로·앞으로 가기로 주소만 바꾼 기록에 도착하면 페이지를 새로 읽어 그 대화를 보여준다. */
export function HistoryGuard() {
  useEffect(() => {
    const visit = (event: PopStateEvent) => {
      if (isAddressOnly(event.state)) window.location.reload();
    };
    window.addEventListener("popstate", visit);
    return () => window.removeEventListener("popstate", visit);
  }, []);
  return null;
}

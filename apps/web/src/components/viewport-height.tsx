"use client";

import { useEffect } from "react";
import { keyboardArea } from "../lib/visible-area";

/** 화면 키보드가 올라오면 보이는 영역을 CSS 변수로 알려 입력창이 키보드 위에 오게 한다. */
export function ViewportHeight() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (viewport === null) return;
    const root = document.documentElement;
    const update = () => {
      const area = keyboardArea(root.clientHeight, viewport);
      if (area === null) {
        delete root.dataset.keyboard;
        root.style.removeProperty("--visible-height");
        root.style.removeProperty("--visible-top");
        return;
      }
      root.dataset.keyboard = "open";
      root.style.setProperty("--visible-height", `${area.height}px`);
      root.style.setProperty("--visible-top", `${area.top}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return null;
}

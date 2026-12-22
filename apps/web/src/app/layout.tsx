import { APP_NAME } from "@jarvis/shared";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { HistoryGuard } from "../components/history-guard";
import { HudBackdrop } from "../components/hud-backdrop";
import { ViewportHeight } from "../components/viewport-height";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  icons: {
    icon: { url: "/icon.svg", type: "image/svg+xml" },
    apple: "/apple-touch-icon.png",
  },
  // 아이폰 홈 화면에 추가했을 때. 상태 표시줄 뒤까지 배경을 그린다.
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "black-translucent",
  },
};

// 노치와 홈 표시줄까지 화면을 쓰고, 여백은 CSS 의 env(safe-area-inset-*) 로 둔다.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#030a12",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <HistoryGuard />
        <ViewportHeight />
        <HudBackdrop />
        {children}
      </body>
    </html>
  );
}

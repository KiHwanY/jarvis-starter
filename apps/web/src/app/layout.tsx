import type { ReactNode } from "react";
import { HistoryGuard } from "../components/history-guard";
import { HudBackdrop } from "../components/hud-backdrop";
import "./globals.css";

export const metadata = {
  title: "Jarvis",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <HistoryGuard />
        <HudBackdrop />
        {children}
      </body>
    </html>
  );
}

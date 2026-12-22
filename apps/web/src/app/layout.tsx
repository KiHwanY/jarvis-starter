import type { ReactNode } from "react";
import { HudBackdrop } from "../components/hud-backdrop";
import "./globals.css";

export const metadata = {
  title: "Jarvis",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <HudBackdrop />
        {children}
      </body>
    </html>
  );
}

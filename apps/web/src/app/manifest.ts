import { APP_NAME } from "@jarvis/shared";
import type { MetadataRoute } from "next";

/** 홈 화면에 추가했을 때의 이름·아이콘·첫 화면. 주소창 없이 앱처럼 열린다. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    lang: "ko",
    start_url: "/chat",
    scope: "/",
    display: "standalone",
    background_color: "#030a12",
    theme_color: "#030a12",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}

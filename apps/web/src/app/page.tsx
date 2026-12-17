import { APP_NAME } from "@jarvis/shared";
import Link from "next/link";

export default function HomePage() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
      <h1>{APP_NAME}</h1>
      <p>
        <Link href="/chat">채팅 시작하기</Link>
      </p>
    </main>
  );
}

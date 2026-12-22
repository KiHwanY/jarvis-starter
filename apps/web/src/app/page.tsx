import { APP_NAME } from "@jarvis/shared";
import Link from "next/link";
import { HoloOrb } from "../components/holo-orb";
import { HudHalo } from "../components/hud-halo";
import styles from "./home.module.css";

export default function HomePage() {
  return (
    <main className={styles.home}>
      <HudHalo>
        <HoloOrb variant="stage" />
      </HudHalo>
      <h1 className={styles.title}>{APP_NAME}</h1>
      <Link href="/chat" className={styles.start}>
        채팅 시작하기
      </Link>
    </main>
  );
}

import { env } from "@jarvis/shared/env";
import { NewChatView } from "../../components/new-chat-view";

export const metadata = { title: "새 대화 · Jarvis" };

export default function NewChatPage() {
  return (
    <NewChatView
      voiceEnabled={env.STT_PROVIDER !== "off"}
      speechEnabled={env.TTS_PROVIDER !== "off"}
    />
  );
}

import { ChatView } from "../../components/chat-view";

export const metadata = { title: "새 대화 · Jarvis" };

export default function NewChatPage() {
  return <ChatView key="new" initialMessages={[]} />;
}

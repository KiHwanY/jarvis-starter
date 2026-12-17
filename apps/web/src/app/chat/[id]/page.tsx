import { getConversation, getCurrentUserId, listMessages } from "@jarvis/db";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ChatView } from "../../../components/chat-view";

export const dynamic = "force-dynamic";

const idSchema = z.uuid();

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: rawId } = await params;
  const parsed = idSchema.safeParse(rawId);
  if (!parsed.success) notFound();
  const id = parsed.data;

  const conversation = await getConversation(getCurrentUserId(), id);
  if (conversation === null) notFound();
  const messages = await listMessages(id);

  return (
    <ChatView
      key={id}
      conversationId={id}
      initialMessages={messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
      }))}
    />
  );
}

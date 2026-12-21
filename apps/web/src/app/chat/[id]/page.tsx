import {
  getConversation,
  getCurrentUserId,
  listMessages,
  listToolCalls,
} from "@jarvis/db";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ChatView } from "../../../components/chat-view";
import type { ToolChipData } from "../../../components/tool-chip";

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
  const [messages, toolCalls] = await Promise.all([
    listMessages(id),
    listToolCalls(id),
  ]);
  // 새로고침 후에도 칩을 보여주려고 툴 기록을 assistant 메시지별로 묶는다(seq 순).
  const toolsByMessage = new Map<string, ToolChipData[]>();
  for (const call of toolCalls) {
    const list = toolsByMessage.get(call.messageId) ?? [];
    list.push({
      id: `${call.messageId}-${call.seq}`,
      name: call.name,
      status: call.status,
      summary: call.summary,
    });
    toolsByMessage.set(call.messageId, list);
  }

  return (
    <ChatView
      key={id}
      conversationId={id}
      initialMessages={messages.map((m) => {
        const tools = toolsByMessage.get(m.id);
        return {
          id: m.id,
          role: m.role,
          content: m.content,
          ...(tools === undefined ? {} : { tools }),
        };
      })}
    />
  );
}

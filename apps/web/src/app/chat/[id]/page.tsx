import {
  getConversation,
  getCurrentUserId,
  listActions,
  listMessages,
  listToolCalls,
} from "@jarvis/db";
import type { ActionView } from "@jarvis/shared/actions";
import { env } from "@jarvis/shared/env";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ChatView } from "../../../components/chat-view";
import type { ToolChipData } from "../../../lib/chat-messages";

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

  const userId = getCurrentUserId();
  const conversation = await getConversation(userId, id);
  if (conversation === null) notFound();
  const [messages, toolCalls, storedActions] = await Promise.all([
    listMessages(id),
    listToolCalls(id),
    listActions(userId, id),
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
  // 확인 카드도 답별로 묶는다. 같은 답 안에서는 만든 순서로 온다.
  const actionsByMessage = new Map<string, ActionView[]>();
  for (const { messageId, createdAt: _createdAt, ...action } of storedActions) {
    const list = actionsByMessage.get(messageId) ?? [];
    list.push(action);
    actionsByMessage.set(messageId, list);
  }

  return (
    <ChatView
      key={id}
      conversationId={id}
      voiceEnabled={env.STT_PROVIDER !== "off"}
      speechEnabled={env.TTS_PROVIDER !== "off"}
      initialMessages={messages.map((m) => {
        const tools = toolsByMessage.get(m.id);
        const actions = actionsByMessage.get(m.id);
        return {
          id: m.id,
          role: m.role,
          content: m.content,
          ...(tools === undefined ? {} : { tools }),
          ...(actions === undefined ? {} : { actions }),
        };
      })}
    />
  );
}

"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { shouldStartOver } from "../lib/new-chat";
import { ChatView } from "./chat-view";

/**
 * 새 대화 화면. 대화가 시작되면 주소만 /chat/{id} 로 바뀌므로, 그 상태에서 "새 대화"를 눌러도
 * Next 는 같은 화면으로 보고 내용을 남긴다. 주소가 /chat 으로 돌아오면 직접 새로 만든다.
 */
export function NewChatView({ voiceEnabled }: { voiceEnabled: boolean }) {
  const pathname = usePathname();
  const [previous, setPrevious] = useState(pathname);
  const [round, setRound] = useState(0);
  if (pathname !== previous) {
    setPrevious(pathname);
    if (shouldStartOver(previous, pathname)) setRound(round + 1);
  }
  return (
    <ChatView key={round} initialMessages={[]} voiceEnabled={voiceEnabled} />
  );
}

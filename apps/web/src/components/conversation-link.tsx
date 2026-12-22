"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface ConversationLinkProps {
  id: string;
  title: string;
}

/** 대화 목록의 한 줄. 지금 보고 있는 대화를 aria-current 로 표시한다(강조 스타일도 이 값을 쓴다). */
export function ConversationLink({ id, title }: ConversationLinkProps) {
  const href = `/chat/${id}`;
  const current = usePathname() === href;
  return (
    <Link href={href} title={title} aria-current={current ? "page" : undefined}>
      <span>{title}</span>
    </Link>
  );
}

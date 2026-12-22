import Link from "next/link";
import type { ToolChipData } from "../lib/chat-messages";
import type { ToolStatus } from "../lib/chat-types";
import styles from "./tool-chip.module.css";

const TOOL_LABELS: Record<string, string> = {
  get_current_time: "현재 시간",
  list_memos: "메모 조회",
  save_memo: "메모 저장",
  delete_memo: "메모 삭제",
  create_event: "일정 등록",
  list_events: "일정 조회",
  delete_event: "일정 삭제",
  remember_fact: "기억 저장",
  search_conversations: "지난 대화 검색",
  web_search: "웹 검색",
};

const STATUS_LABELS: Record<ToolStatus, string> = {
  running: "실행 중",
  ok: "완료",
  error: "오류",
  blocked: "실행 안 함",
  confirm_requested: "확인 요청",
};

interface ToolChipProps {
  tool: ToolChipData;
  /** 이 답을 아직 만드는 중인지. 이때 화면을 떠나면 답이 중단되므로 링크를 두지 않는다. */
  answering?: boolean;
}

/** 툴 실행 표시. 요약에는 사용자·모델 입력이 섞이므로 텍스트 노드로만 렌더링한다(HTML 미해석). */
export function ToolChip({ tool, answering = false }: ToolChipProps) {
  const label = tool.summary ?? TOOL_LABELS[tool.name] ?? tool.name;
  const chip = (
    <span className={styles.chip} data-status={tool.status}>
      {`[도구] ${label} · ${STATUS_LABELS[tool.status]}`}
    </span>
  );
  // 잘못 기억했거나 가득 찼을 때 바로 확인하고 지울 수 있게 한다.
  if (tool.name !== "remember_fact" || answering) return chip;
  return (
    <>
      {chip}
      <Link href="/memory" className={styles.link}>
        기억 보기
      </Link>
    </>
  );
}

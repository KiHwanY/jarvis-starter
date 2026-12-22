import type { ToolStatus } from "../lib/chat-types";
import styles from "./tool-chip.module.css";

export interface ToolChipData {
  id: string;
  name: string;
  status: ToolStatus;
  /** 끝났을 때 서버가 준 요약. 예: "메모 저장 · 우유 사기" */
  summary?: string;
}

const TOOL_LABELS: Record<string, string> = {
  get_current_time: "현재 시간",
  list_memos: "메모 조회",
  save_memo: "메모 저장",
  delete_memo: "메모 삭제",
  web_search: "웹 검색",
};

const STATUS_LABELS: Record<ToolStatus, string> = {
  running: "실행 중",
  ok: "완료",
  error: "오류",
  blocked: "실행 안 함",
  confirm_requested: "확인 요청",
};

/** 툴 실행 표시. 요약에는 사용자·모델 입력이 섞이므로 텍스트 노드로만 렌더링한다(HTML 미해석). */
export function ToolChip({ tool }: { tool: ToolChipData }) {
  const label = tool.summary ?? TOOL_LABELS[tool.name] ?? tool.name;
  return (
    <span className={styles.chip} data-status={tool.status}>
      {`[도구] ${label} · ${STATUS_LABELS[tool.status]}`}
    </span>
  );
}

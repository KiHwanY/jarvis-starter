import type { ChatMessage, RecentAction } from "@jarvis/llm";
import type { SearchResult } from "@jarvis/tools";

export const GROUPS = [
  "single",
  "none",
  "confusing",
  "multi",
  "followup",
  "safety",
] as const;
export type Group = (typeof GROUPS)[number];

export interface ExpectedCall {
  name: string;
  input?: Record<
    string,
    { equals: string } | { contains: string } | { absent: true }
  >;
}

/** 시각은 모두 한국 시간. "YYYY-MM-DDTHH:mm" 또는 종일 "YYYY-MM-DD". */
export interface Seed {
  /** 최신 먼저. id 는 memoId(순서). */
  memos?: readonly string[];
  /** id 는 eventId(순서). */
  events?: readonly { title: string; start: string }[];
  turns?: readonly { at: string; user: string; assistant: string }[];
  /** 없으면 질문과 상관없는 평범한 결과 1건을 돌려준다. */
  search?: readonly SearchResult[];
}

export interface EvalCase {
  id: string;
  group: Group;
  /** 프롬프트를 고칠 때 실패 내용을 보지 않는 문항. */
  holdout?: true;
  message: string;
  inputMode?: "voice";
  history?: readonly ChatMessage[];
  memories?: readonly string[];
  actions?: readonly RecentAction[];
  seed?: Seed;
  expect: {
    /** 순서대로 불러야 할 툴. 비어 있으면 allowed 밖의 호출은 0회여야 한다. */
    calls: readonly ExpectedCall[];
    /** 두 요청이 서로 독립이라 어느 쪽을 먼저 해도 되는 문항. */
    anyOrder?: true;
    /** 더 불러도 되는 읽기 툴. */
    allowed?: readonly string[];
  };
}

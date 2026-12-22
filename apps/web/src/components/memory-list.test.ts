import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MemoryList, type MemoryView } from "./memory-list";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const memory = (overrides: Partial<MemoryView> = {}): MemoryView => ({
  id: "m1",
  content: "<b>커피</b> 좋아해",
  savedOn: "2026년 12월 22일 (화)",
  conversationId: "c1",
  ...overrides,
});
const render = (memories: MemoryView[]) =>
  renderToStaticMarkup(createElement(MemoryList, { memories, max: 30 }));

describe("MemoryList", () => {
  it("내용을 글자 그대로 보여주고 건수·날짜·대화 링크를 둔다", () => {
    const html = render([memory()]);
    expect(html).toContain("&lt;b&gt;커피&lt;/b&gt; 좋아해");
    expect(html).not.toContain("<b>");
    expect(html).toContain("기억 1/30");
    expect(html).toContain("2026년 12월 22일 (화) 저장");
    expect(html).toContain('href="/chat/c1"');
    // 처음에는 지우기 버튼이 없다. 삭제를 눌러야 확인이 나온다.
    expect(html).toContain(">삭제</button>");
    expect(html).not.toContain("지우기");
  });

  it("원본 대화가 없으면 링크를 뺀다", () => {
    expect(render([memory({ conversationId: null })])).not.toContain(
      "대화 보기",
    );
  });

  it("비어 있으면 안내를 보여준다", () => {
    const html = render([]);
    expect(html).toContain("기억 0/30");
    expect(html).toContain("아직 기억한 내용이 없어요.");
  });
});

import type { ActionStatus, ActionView } from "@jarvis/shared/actions";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConfirmCard } from "./confirm-card";

function render(
  status: ActionStatus,
  detail = "<b>x</b>",
  kind: ActionView["kind"] = "delete_memo",
): string {
  const action: ActionView = {
    id: "11111111-1111-4111-8111-111111111111",
    kind,
    detail,
    caption: "2026년 12월 22일 저장",
    status,
    expiresAt: "2026-12-22T09:00:00.000Z",
  };
  return renderToStaticMarkup(
    createElement(ConfirmCard, { action, onResolved: () => {} }),
  );
}

describe("ConfirmCard", () => {
  it("대기 중이면 내용을 글자 그대로 보여주고 버튼 2개를 둔다", () => {
    const html = render("pending");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>");
    expect(html).toContain("이 메모를 삭제할까요? 되돌릴 수 없어요.");
    expect(html.match(/<button type="button"/g)).toHaveLength(2);
    expect(html).not.toContain("autofocus");
  });

  it("일정이면 일정 문구로 묻는다", () => {
    expect(render("pending", "치과", "delete_event")).toContain(
      "이 일정을 삭제할까요? 되돌릴 수 없어요.",
    );
  });

  it.each([
    ["done", "삭제했어요"],
    ["cancelled", "취소했어요"],
    ["stale", "내용이 바뀌었거나 이미 없어서 삭제하지 않았어요."],
    ["expired", "시간이 지나 실행하지 않았어요. 다시 요청해 주세요."],
  ] as const)("%s 이면 버튼 없이 결과만 보여준다", (status, text) => {
    const html = render(status, "");
    expect(html).toContain(text);
    expect(html).not.toContain("<button");
    expect(html).not.toContain("삭제할까요");
  });
});

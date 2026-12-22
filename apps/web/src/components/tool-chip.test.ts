import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ToolStatus } from "../lib/chat-types";
import { ToolChip } from "./tool-chip";

const render = (name: string, status: ToolStatus, answering = false) =>
  renderToStaticMarkup(
    createElement(ToolChip, {
      tool: { id: "t1", name, status, summary: "요약" },
      answering,
    }),
  );

describe("ToolChip", () => {
  it("기억 도구는 답이 끝난 뒤에만 기억 화면 링크를 둔다", () => {
    expect(render("remember_fact", "ok")).toContain('href="/memory"');
    expect(render("remember_fact", "error")).toContain('href="/memory"');
    expect(render("remember_fact", "ok", true)).not.toContain("href");
  });

  it("다른 도구에는 링크가 없다", () => {
    expect(render("save_memo", "ok")).not.toContain("href");
  });
});

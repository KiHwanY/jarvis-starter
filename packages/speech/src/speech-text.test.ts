import { describe, expect, it } from "vitest";
import {
  CODE_NOTICE,
  MAX_SPEECH_CHARS,
  TRUNCATED_NOTICE,
  toSpeechText,
} from "./speech-text";

const speak = (markdown: string) => toSpeechText(markdown).text;

describe("toSpeechText — markdown", () => {
  it("reads emphasis, link names and bare URLs (AC4)", () => {
    expect(speak("**굵게** [네이버](https://naver.com) https://a.b/c")).toBe(
      "굵게 네이버 링크",
    );
  });

  it.each([
    ["*기울임*은 _이렇게_ ~~취소~~ ***둘 다***", "기울임은 이렇게 취소 둘 다"],
    ["`bun run dev` 실행", "bun run dev 실행"],
    ["save_memo_tool 과 2*3*4", "save_memo_tool 과 2*3*4"],
    ["## 제목\n\n- 하나\n* 둘\n- [x] 셋\n> 인용", "제목\n하나\n둘\n셋\n인용"],
    ["1. 우유\n2. 빵", "1. 우유\n2. 빵"],
    ["위\n\n---\n\n아래", "위\n아래"],
    ["안녕 <b>x</b><!-- 숨김 --> 끝", "안녕 x 끝"],
    ["3 < 5 이고 7 > 2", "3 < 5 이고 7 > 2"],
    ["맑음 ☀️ 👨‍👩‍👧 🇰🇷 1️⃣번", "맑음 1번"],
    ["가\u0000나\u200b다\r\n라", "가나다\n라"],
  ])("%j → %j", (input, expected) => {
    expect(speak(input)).toBe(expected);
  });

  it("replaces code blocks with a notice only, even when unclosed", () => {
    expect(speak("```ts\nconst a = 1;\n```")).toBe(CODE_NOTICE);
    expect(speak("~~~\nrm -rf\n~~~\n끝")).toBe(`${CODE_NOTICE}\n끝`);
    expect(speak("앞\n```\nconst secret = 1;")).toBe(`앞\n${CODE_NOTICE}`);
  });

  it("finds code blocks inside lists and quotes and keeps the text after them", () => {
    expect(speak("- ```js\n  const a=1;\n  ```\n끝")).toBe(
      `${CODE_NOTICE}\n끝`,
    );
    expect(speak("> ```js\n> const a=1;\n> ```\n끝")).toBe(
      `${CODE_NOTICE}\n끝`,
    );
    expect(speak("1. ````\n```\n````\n끝")).toBe(`${CODE_NOTICE}\n끝`);
    // 인용 밖에서 연 블록은 안의 "> ```" 로 닫히지 않는다.
    expect(speak("```\n> ```\n코드\n```\n끝")).toBe(`${CODE_NOTICE}\n끝`);
    // 인용이 끝나면 닫히지 않은 블록도 끝난다.
    expect(speak("> ```\n> const a=1;\n끝")).toBe(`${CODE_NOTICE}\n끝`);
  });

  it("treats triple backticks closed on the same line as inline code", () => {
    expect(speak("```npm i``` 를 실행하세요.\n그다음 재시작하세요.")).toBe(
      "npm i 를 실행하세요.\n그다음 재시작하세요.",
    );
  });

  it.each([
    ["`a*b*c` 와 `__init__`", "a*b*c 와 __init__"],
    ["2**10 은 1024, 3**2 는 9", "2**10 은 1024, 3**2 는 9"],
    ["API**key**는 **굵게** 끝", "APIkey는 굵게 끝"],
    ['<h1 data-v2="x">큰</h1> 글', "큰 글"],
    ["a<b 이고 c>d", "a< b 이고 c>d"],
    ["\\*별\\* A &amp; B", "*별* A & B"],
    ["- # 제목\n- > 인용", "제목\n인용"],
    ["[![그림](https://i.g/a.png)](https://a.b) 옆", "그림 옆"],
    ["날씨 [[1]](https://a.b).", "날씨 1."],
    ["HTTPS://A.B 참고", "링크 참고"],
  ])("keeps the meaning of %j", (input, expected) => {
    expect(speak(input)).toBe(expected);
  });

  it("leaves nothing a speech model could take as a directive", () => {
    for (const input of [
      '<b<i>reak time="3s"/>안녕',
      "<🎉break/>안녕",
      "<]break/>안녕",
      '&lt;break time="3s"/&gt;안녕',
      '`<break time="3s"/>` 안녕',
      '\\<break time="3s"/>안녕',
      "[laughs] 안녕",
      "\\[laughs\\] 안녕",
    ]) {
      const text = speak(input);
      expect(text, input).not.toMatch(/<[A-Za-z/]|[[\]]/);
      expect(text, input).toContain("안녕");
    }
  });

  it("joins table cells and drops the separator", () => {
    const table = "| 도시 | 기온 |\n| --- | :-: |\n| 서울 | 3도 |";
    expect(speak(table)).toBe("도시, 기온\n서울, 3도");
    expect(speak("도시 | 기온\n--- | ---\n서울 | 3도\n\na | b")).toBe(
      "도시, 기온\n서울, 3도\na | b",
    );
  });

  it("collapses consecutive URLs and keeps following text", () => {
    expect(
      speak("출처:\n- https://a.b\n- https://c.d/e?f=1\n- <https://g.h>"),
    ).toBe("출처:\n링크");
    expect(speak("https://a.b/c에서 봤다. (https://d.e/f).")).toBe(
      "링크에서 봤다. (링크).",
    );
    expect(speak("[위키](https://ko.wikipedia.org/wiki/A_(B)) 참고")).toBe(
      "위키 참고",
    );
  });

  it("returns an empty string when nothing is readable", () => {
    for (const input of ["", "---", "   ", "🎉", "***", "..."]) {
      expect(toSpeechText(input)).toEqual({ text: "", truncated: false });
    }
  });
});

describe("toSpeechText — length limit", () => {
  it("keeps text at the limit untouched", () => {
    const text = "가".repeat(MAX_SPEECH_CHARS);
    expect(toSpeechText(text)).toEqual({ text, truncated: false });
  });

  it("cuts a 2,000-char answer at a sentence end and appends the notice (AC4)", () => {
    const sentence = "오늘은 맑아요. ";
    const result = toSpeechText(sentence.repeat(250));
    expect(result.truncated).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(MAX_SPEECH_CHARS);
    expect(result.text.endsWith(`맑아요. ${TRUNCATED_NOTICE}`)).toBe(true);
  });

  it("cuts by length when there is no sentence end", () => {
    const { text } = toSpeechText("가".repeat(2000));
    expect(text.length).toBe(MAX_SPEECH_CHARS);
    expect(text.endsWith(` ${TRUNCATED_NOTICE}`)).toBe(true);
  });

  it("does not cut after a decimal point or a list number", () => {
    const { text } = toSpeechText(`끝났다. 값은 3.${"1".repeat(100)}`, 40);
    expect(text).toBe(`끝났다. ${TRUNCATED_NOTICE}`);
    const list = toSpeechText(`첫 문장이다.\n12. ${"가".repeat(100)}`, 40);
    expect(list.text).toBe(`첫 문장이다. ${TRUNCATED_NOTICE}`);
  });

  it("treats a closing quote as part of the sentence end", () => {
    const { text } = toSpeechText(`그는 "좋다." ${"가".repeat(100)}`, 40);
    expect(text).toBe(`그는 "좋다." ${TRUNCATED_NOTICE}`);
  });

  it("never leaves half of a surrogate pair", () => {
    const { text } = toSpeechText("𠮷".repeat(400));
    expect(text).not.toMatch(/\p{Cs}/u);
    expect(text.length).toBeLessThanOrEqual(MAX_SPEECH_CHARS);
  });

  it("handles hostile 20,000-char input quickly", () => {
    for (const unit of [
      "[",
      "[x](",
      "**a",
      "<a",
      "`",
      ".",
      "*a ",
      "_a",
      "|",
      "> ",
      "<!--",
      "https://",
      "`a",
      "\\*",
      "<a b=c ",
      "1",
    ]) {
      const body = unit.repeat(Math.floor(19_000 / unit.length));
      const started = performance.now();
      toSpeechText(body);
      toSpeechText(`https://${body}a`);
      expect(performance.now() - started, unit).toBeLessThan(500);
    }
  });
});

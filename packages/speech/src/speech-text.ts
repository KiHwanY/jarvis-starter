/** 읽을 글의 최종 길이 상한. 붙는 안내 문구까지 포함한다(Q6). */
export const MAX_SPEECH_CHARS = 500;
export const CODE_NOTICE = "코드는 화면에서 확인해 주세요.";
export const TRUNCATED_NOTICE = "나머지는 화면에서 확인해 주세요.";

/** 정리 중에만 쓰는 자리표시(사용자 영역 문자). 입력에 있던 것은 먼저 지운다. */
const LINK_MARK = "\uE000";
const HOLD_MARK = "\uE001";
/** 한글 조사("https://a.b에서")를 살리려고 ASCII 만 주소로 본다. 한글이 든 주소는 그 앞까지만 "링크"가 된다. */
const URL_PATTERN = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi;
const URL_TRAILING = ".,;:!?)]'*_";
const LINK_TARGET = String.raw`\((?:[^()\n]|\([^()\n]*\))*\)`;
const IMAGE_PATTERN = new RegExp(
  String.raw`!\[([^[\]\n]*)\]${LINK_TARGET}`,
  "g",
);
/** 이름 안의 대괄호 한 단계("[[1]](주소)")까지 허용한다. */
const LINK_PATTERN = new RegExp(
  String.raw`\[((?:[^[\]\n]|\[[^[\]\n]*\])*)\]${LINK_TARGET}`,
  "g",
);
/** 속성까지 태그 모양인 것만. "a<b 이고 c>d" 같은 부등호는 건드리지 않는다. */
const TAG_PATTERN =
  /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][A-Za-z0-9_:-]*(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'<>=]+))?)*\s*\/?>/g;
const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

/** 제어문자(줄바꿈·탭 제외)와 보이지 않는 서식 문자, 사용자 영역 문자, 짝 없는 서로게이트를 지운다. */
function stripInvisible(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]/gu, "")
    .replace(/[\p{Cf}\p{Co}\p{Cs}]/gu, "");
}

/**
 * 코드 블록을 안내 문구 한 줄로 바꾼다. 목록·인용 안의 블록도 찾는다.
 * 닫히지 않은 블록은 끝(인용 안이면 인용의 끝)까지 코드로 본다.
 */
function replaceCodeBlocks(lines: readonly string[]): string[] {
  const out: string[] = [];
  let open: { fence: string; quoted: boolean } | null = null;
  for (const line of lines) {
    const quoted = line.trimStart().startsWith(">");
    if (open?.quoted && !quoted) open = null;
    if (open === null) {
      const content = line.replace(/^(?:\s*(?:>|[-*+]\s|\d+[.)]\s))*\s*/, "");
      // 같은 줄에서 닫히는 백틱 3개는 블록이 아니라 인라인 코드다.
      const fence = /^(?:`{3,}(?!.*`)|~{3,})/.exec(content)?.[0];
      if (fence === undefined) {
        out.push(line);
      } else {
        open = { fence, quoted };
        out.push(CODE_NOTICE);
      }
      continue;
    }
    // 인용 밖에서 연 블록이면 "> ```" 는 닫는 줄이 아니라 코드 내용이다.
    const content = (open.quoted ? line.replace(/^[>\s]+/, "") : line).trim();
    if (
      content.startsWith(open.fence) &&
      content.replaceAll(open.fence.charAt(0), "") === ""
    ) {
      open = null;
    }
  }
  return out;
}

/** 인라인 코드의 내용과 이스케이프된 기호를 떼어 두어 마크다운으로 해석되지 않게 한다. */
function holdLiterals(text: string): { text: string; held: string[] } {
  const held: string[] = [];
  const replaced = text.replace(
    /`+([^`\n]*)`+|\\([!-/:-@[-`{-~])/g,
    (_match, code?: string, escaped?: string) => {
      held.push(code ?? escaped ?? "");
      return `${HOLD_MARK}${held.length - 1}${HOLD_MARK}`;
    },
  );
  return { text: replaced, held };
}

function restoreLiterals(text: string, held: readonly string[]): string {
  return text.replace(
    new RegExp(`${HOLD_MARK}(\\d+)${HOLD_MARK}`, "g"),
    (_match, index: string) => held[Number(index)] ?? "",
  );
}

/** 표 구분선, 가로줄처럼 기호뿐인 줄. */
function isRule(line: string): boolean {
  return /^[\s|:\-*_=]*$/.test(line) && /[-*_=]{3}|\|/.test(line);
}

/** 표의 행은 칸을 쉼표로 잇고 구분선·가로줄은 버린다. */
function flattenTables(lines: readonly string[]): string[] {
  const out: string[] = [];
  let inTable = false;
  lines.forEach((line, i) => {
    const next = lines[i + 1] ?? "";
    if (!line.includes("|")) inTable = false;
    else if (line.trim().startsWith("|")) inTable = true;
    else if (next.includes("|") && next.includes("-") && isRule(next))
      inTable = true;
    if (isRule(line)) return;
    if (!inTable) {
      out.push(line);
      return;
    }
    const cells = line.split("|").map((cell) => cell.trim());
    out.push(cells.filter((cell) => cell !== "").join(", "));
  });
  return out;
}

/** 줄 앞의 인용·제목·목록·체크 기호를 뗀다(겹친 것까지). 번호 목록의 번호는 읽을 수 있으므로 남긴다. */
function stripLinePrefix(line: string): string {
  return line.trim().replace(/^(?:(?:>|#{1,6}\s|[-*+]\s|\[[ xX]\]\s)\s*)+/, "");
}

function replaceUrls(text: string): string {
  return text.replace(URL_PATTERN, (url) => {
    let end = url.length;
    while (URL_TRAILING.includes(url.charAt(end - 1))) end--;
    return LINK_MARK + url.slice(end);
  });
}

function stripInline(text: string): string {
  return text
    .replace(IMAGE_PATTERN, "$1")
    .replace(LINK_PATTERN, "$1")
    .replace(/<(https?:\/\/[^\s<>]*)>/gi, "$1")
    .replace(/<!--[^>]*-->/g, "")
    .replace(TAG_PATTERN, "")
    .replace(
      // 여는 기호의 양쪽이 모두 숫자면(2**10) 강조가 아니다.
      /(?:(?<!\d)|(?=(?:\*\*|__|~~)\D))(\*\*|__|~~)(?=\S)([^\n]*?\S)\1/g,
      "$2",
    )
    .replace(/(?<![\w*])\*(?=\S)([^*\n]*[^*\s])\*(?![\w*])/g, "$1")
    .replace(/(?<!\w)_(?=\S)([^_\n]*[^_\s])_(?!\w)/g, "$1");
}

/**
 * 공급자가 명령으로 읽을 수 있는 모양을 없앤다. 태그(<break/>)는 "<" 뒤를 띄우고,
 * 일부 음성 모델이 연기 지시로 읽는 "[laughs]" 는 대괄호를 뗀다.
 */
function neutralizeDirectives(text: string): string {
  return (
    text
      .replace(
        /&(?:amp|lt|gt|quot|#39|nbsp);/g,
        (name) => ENTITIES[name] ?? name,
      )
      .replace(/\[/g, " ")
      .replace(/\]/g, "")
      // 위에서 글자가 지워지며 새로 생긴 태그 모양까지 잡도록 마지막에 한다.
      .replace(/<(?=[A-Za-z/!?])/g, "< ")
  );
}

function stripEmoji(text: string): string {
  return text
    .replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}/gu, "")
    .replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F\u20E3]/gu, "");
}

/** limit 안에서 마지막 문장 끝까지 자른다. 문장 끝이 없으면 글자 수로 자른다. */
function cutAtSentence(text: string, limit: number): string {
  // 바로 뒤 글자까지 봐야 limit 위치에서 끝난 문장을 알아볼 수 있다.
  const window = text.slice(0, limit + 1);
  let end = 0;
  // 번호 목록의 "1." 은 문장 끝으로 보지 않는다.
  for (const match of window.matchAll(/(?<!^\d+)[.!?…。]["'”’)]*(?=\s)|\n/gm)) {
    end = match.index + match[0].trimEnd().length;
  }
  const cut = text.slice(0, end > 0 ? end : limit);
  // 서로게이트 쌍의 앞쪽만 남으면 버린다.
  return cut.replace(/[\uD800-\uDBFF]$/, "").trimEnd();
}

/**
 * 답변 마크다운을 소리 내어 읽을 글로 바꾼다. 서버에서만 부르고 화면의 답은 바꾸지 않는다.
 * 읽을 글자(문자·숫자)가 없으면 빈 문자열을 돌려준다.
 */
export function toSpeechText(
  markdown: string,
  maxChars: number = MAX_SPEECH_CHARS,
): { text: string; truncated: boolean } {
  const blocks = replaceCodeBlocks(stripInvisible(markdown).split("\n"));
  const { text: source, held } = holdLiterals(blocks.join("\n"));
  const lines = flattenTables(source.split("\n")).map(stripLinePrefix);
  const plain = restoreLiterals(stripInline(lines.join("\n")), held);
  const text = neutralizeDirectives(stripEmoji(replaceUrls(plain)))
    .replace(new RegExp(`${LINK_MARK}(?:[\\s,]*${LINK_MARK})*`, "g"), "링크")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return { text: "", truncated: false };
  if (text.length <= maxChars) return { text, truncated: false };
  const room = maxChars - TRUNCATED_NOTICE.length - 1;
  const head = room > 0 ? cutAtSentence(text, room) : "";
  return {
    text: `${head} ${TRUNCATED_NOTICE}`.trim().slice(0, maxChars),
    truncated: true,
  };
}

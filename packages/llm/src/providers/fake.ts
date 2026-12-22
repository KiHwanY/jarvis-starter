import {
  type ChatMessage,
  LlmError,
  type LlmEvent,
  type LlmMessage,
  type LlmProvider,
  type StreamChatOptions,
  type ToolCall,
} from "../types";

/**
 * script 모드에서 호출 1회가 내보낼 응답. toolCalls 가 있으면 stopReason 은 tool_use.
 * script 는 tools·toolChoice 를 무시하고 그대로 낸다(루프 상한 테스트에서 "none" 이후에도 툴을 부르는 모델을 흉내 내기 위함).
 */
export interface FakeTurn {
  text?: string;
  toolCalls?: { name: string; input: unknown }[];
}

export interface FakeProviderOptions {
  /** delta 사이 지연(ms). 기본 20. */
  delayMs?: number;
  /** delta 하나의 글자 수. 기본 3. */
  chunkSize?: number;
  /** 호출마다 순서대로 소비할 응답(단위 테스트용). 다 쓰면 기본 동작으로 돌아간다. */
  script?: readonly FakeTurn[];
}

const TOOL_RESULT_PREVIEW_CHARS = 120;
/** 목록 결과는 앞부분이 untrusted 안내문이라 더 길게 보여 준다. */
const LIST_RESULT_PREVIEW_CHARS = 600;
/** "<검색어> … 지워줘": 목록을 조회한 다음 첫 id 로 삭제 확인을 요청한다. */
const DELETE_FLOWS = [
  {
    phrase: "메모 지워줘",
    list: "list_memos",
    remove: "delete_memo",
    idKey: "memoId",
  },
  {
    phrase: "일정 지워줘",
    list: "list_events",
    remove: "delete_event",
    idKey: "eventId",
  },
] as const;
const SEARCH_CONVERSATIONS = /지난 대화 (.+) 찾아줘/;
const CREATE_EVENT = /일정 등록 ([^\s~]+)(?:~(\S+))? (.+)/;
const LIST_EVENTS = /일정 목록(?: ([^\s~]+)~(\S+))?/;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new LlmError("aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new LlmError("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function isUserMessage(message: LlmMessage): message is ChatMessage {
  return message.role === "user";
}

export function fakeReply(messages: readonly LlmMessage[]): string {
  const lastUser = messages.findLast(isUserMessage);
  return `가짜 응답(맥락 ${messages.length}개): ${lastUser?.content ?? ""}`;
}

/** 앞부분(키워드 앞)을 잘라 trim 한다. 키워드가 맨 앞이면 빈 문자열. */
function before(text: string, keyword: string): string {
  return text.slice(0, text.indexOf(keyword)).trim();
}

/**
 * 키워드 모드(curl·qa 용): 해당 툴이 주어졌고 toolChoice 가 none 이 아닐 때만 툴을 부른다.
 * 순서: "메모해줘" → save_memo, "<내용> 기억해줘" → remember_fact, "기억 확인" → 받은 memory 를 그대로 답함, "지난 대화 <검색어> 찾아줘" → search_conversations, "메모 목록" → list_memos, "<검색어> 메모(일정) 지워줘" → list_* → delete_*, "일정 등록 <start>[~<end>] <제목>" → create_event, "일정 목록 [<from>~<to>]" → list_events, "몇 시"/"시간" → get_current_time, "검색" → web_search.
 */
function keywordTurn(
  messages: readonly LlmMessage[],
  opts: StreamChatOptions,
): FakeTurn {
  const toolsEnabled = opts.toolChoice !== "none";
  const has = (name: string) =>
    toolsEnabled && (opts.tools ?? []).some((t) => t.name === name);
  const last = messages.at(-1);
  if (last?.role === "tool") {
    const first = last.results[0]?.content ?? "";
    const previous = messages.at(-2);
    const calledName =
      previous !== undefined && "toolCalls" in previous
        ? previous.toolCalls[0]?.name
        : undefined;
    const isList =
      calledName?.startsWith("list_") === true ||
      calledName === "search_conversations";
    const request = messages.findLast(isUserMessage)?.content ?? "";
    const targetId = /id: ([0-9a-f-]{36})/.exec(first)?.[1];
    const flow = DELETE_FLOWS.find(
      (f) => f.list === calledName && request.includes(f.phrase),
    );
    if (flow !== undefined && targetId !== undefined && has(flow.remove)) {
      return {
        toolCalls: [{ name: flow.remove, input: { [flow.idKey]: targetId } }],
      };
    }
    const previewChars = isList
      ? LIST_RESULT_PREVIEW_CHARS
      : TOOL_RESULT_PREVIEW_CHARS;
    return {
      text: `가짜 응답(도구 결과): ${Array.from(first).slice(0, previewChars).join("")}`,
    };
  }
  if (last !== undefined && isUserMessage(last)) {
    const text = last.content;
    if (text.includes("메모해줘") && has("save_memo")) {
      return {
        toolCalls: [
          { name: "save_memo", input: { content: before(text, "메모해줘") } },
        ],
      };
    }
    if (text.includes("기억해줘") && has("remember_fact")) {
      return {
        toolCalls: [
          {
            name: "remember_fact",
            input: { content: before(text, "기억해줘") },
          },
        ],
      };
    }
    if (text.includes("기억 확인")) {
      return { text: opts.memory ?? "기억 없음" };
    }
    const past = SEARCH_CONVERSATIONS.exec(text)?.[1]?.trim();
    if (past !== undefined && has("search_conversations")) {
      return {
        toolCalls: [
          {
            name: "search_conversations",
            input: { query: past, keywords: past.split(/\s+/).slice(0, 5) },
          },
        ],
      };
    }
    const flow = DELETE_FLOWS.find((f) => text.includes(f.phrase));
    if (flow !== undefined && has(flow.list)) {
      const query = before(text, flow.phrase);
      return {
        toolCalls: [{ name: flow.list, input: query === "" ? {} : { query } }],
      };
    }
    if (text.includes("메모 목록") && has("list_memos")) {
      return { toolCalls: [{ name: "list_memos", input: {} }] };
    }
    const created = CREATE_EVENT.exec(text);
    if (created !== null && has("create_event")) {
      const [, start, end, title] = created;
      return {
        toolCalls: [
          {
            name: "create_event",
            input: { title, start, ...(end === undefined ? {} : { end }) },
          },
        ],
      };
    }
    const listed = LIST_EVENTS.exec(text);
    if (listed !== null && has("list_events")) {
      const [, from, to] = listed;
      return {
        toolCalls: [
          {
            name: "list_events",
            input: from === undefined ? {} : { from, to },
          },
        ],
      };
    }
    if (
      (text.includes("몇 시") || text.includes("시간")) &&
      has("get_current_time")
    ) {
      return { toolCalls: [{ name: "get_current_time", input: {} }] };
    }
    if (text.includes("검색") && has("web_search")) {
      return {
        toolCalls: [
          { name: "web_search", input: { query: before(text, "검색") } },
        ],
      };
    }
  }
  return { text: fakeReply(messages) };
}

/** 키 없이 쓰는 결정적 공급자(개발·qa·테스트용, Q7). production 에서는 env 검증이 막는다. */
export function createFakeProvider(
  options: FakeProviderOptions = {},
): LlmProvider {
  const delayMs = options.delayMs ?? 20;
  const chunkSize = options.chunkSize ?? 3;
  const script = options.script ?? [];
  let callIndex = 0;
  let toolCallSeq = 0;
  return {
    name: "fake",
    async *streamChat(messages, opts): AsyncIterable<LlmEvent> {
      const scripted = script[callIndex];
      callIndex += 1;
      const turn = scripted ?? keywordTurn(messages, opts);

      const toolCalls: ToolCall[] = (turn.toolCalls ?? []).map((call) => {
        toolCallSeq += 1;
        return {
          id: `fake_call_${toolCallSeq}`,
          name: call.name,
          input: call.input,
        };
      });
      for (const call of toolCalls) {
        await sleep(delayMs, opts.signal);
        yield { type: "tool_call_start", id: call.id, name: call.name };
      }
      const text = Array.from(turn.text ?? "");
      for (let i = 0; i < text.length; i += chunkSize) {
        await sleep(delayMs, opts.signal);
        yield { type: "delta", text: text.slice(i, i + chunkSize).join("") };
      }
      yield {
        type: "done",
        usage: { inputTokens: 10, outputTokens: 10 },
        model: "fake",
        stopReason: toolCalls.length > 0 ? "tool_use" : "end",
        toolCalls,
      };
    },
  };
}

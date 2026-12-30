import { parseKstLocal } from "@jarvis/shared/time";
import type { EventRow, FoundTurn, MemoRow, SearchResult } from "@jarvis/tools";
import type { ChatToolDeps } from "../src/server/tool-registry";
import type { Seed } from "./types";

/** 모든 문항의 현재 시각: 2027-01-06(수) 오전 10:00. */
export const EVAL_NOW = new Date("2027-01-06T10:00:00+09:00");
const DAY_MS = 24 * 60 * 60 * 1000;

const uuid = (kind: number, index: number) =>
  `00000000-0000-4000-8000-${String(kind * 1000 + index).padStart(12, "0")}`;
export const memoId = (index: number) => uuid(1, index);
export const eventId = (index: number) => uuid(2, index);

function at(text: string): { at: Date; allDay: boolean } {
  const parsed = parseKstLocal(text);
  if (parsed === null) throw new Error(`invalid seed time: ${text}`);
  return parsed;
}

const has = (text: string, word: string) =>
  text.toLowerCase().includes(word.toLowerCase());

const DEFAULT_RESULT: SearchResult = {
  title: "검색 결과",
  url: "https://example.com/result",
  snippet: "요청한 내용을 정리한 안내 페이지입니다.",
};

/** 메모리 안에서만 동작하는 저장소. DB·네트워크를 쓰지 않는다. 문항마다 새로 만든다. */
export function createMemoryTools(seed: Seed): ChatToolDeps {
  const memos: MemoRow[] = (seed.memos ?? []).map((content, i) => ({
    id: memoId(i),
    content,
    createdAt: new Date(EVAL_NOW.getTime() - (i + 1) * DAY_MS),
  }));
  const events: EventRow[] = (seed.events ?? []).map(({ title, start }, i) => {
    const { at: startsAt, allDay } = at(start);
    const endsAt = allDay ? new Date(startsAt.getTime() + DAY_MS) : null;
    return { id: eventId(i), title, startsAt, allDay, endsAt };
  });
  const turns: FoundTurn[] = (seed.turns ?? []).map((turn) => ({
    askedAt: at(turn.at).at,
    userText: turn.user,
    assistantText: turn.assistant,
  }));
  let memoryCount = 0;

  return {
    async insertMemo({ content }) {
      const memo = {
        id: memoId(memos.length),
        content,
        createdAt: EVAL_NOW,
      };
      memos.unshift(memo);
      return memo;
    },
    async listMemos(_userId, { query, limit }) {
      return memos
        .filter((m) => query === undefined || has(m.content, query))
        .slice(0, limit);
    },
    async findMemo(_userId, id) {
      const memo = memos.find((m) => m.id === id);
      return memo === undefined ? null : { ...memo, fingerprint: id };
    },
    async insertEvent({ title, startsAt, endsAt, allDay }) {
      const id = eventId(events.length);
      events.push({ id, title, startsAt, endsAt, allDay });
      return { id };
    },
    async countOverlaps(_userId, range) {
      // 종료가 없으면 1분으로 본다. 맞닿은 일정은 겹치지 않는다(DB 와 같다).
      const endOf = (e: { startsAt: Date; endsAt: Date | null }) =>
        e.endsAt?.getTime() ?? e.startsAt.getTime() + 60_000;
      return events.filter(
        (e) =>
          !e.allDay &&
          e.startsAt.getTime() < endOf(range) &&
          endOf(e) > range.startsAt.getTime(),
      ).length;
    },
    async listEvents(_userId, { from, to, query, limit }) {
      return events
        .filter(
          (e) =>
            e.startsAt < to &&
            (e.endsAt === null ? e.startsAt >= from : e.endsAt > from) &&
            (query === undefined || has(e.title, query)),
        )
        .toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
        .slice(0, limit);
    },
    async findEvent(_userId, id) {
      const event = events.find((e) => e.id === id);
      return event === undefined ? null : { ...event, fingerprint: id };
    },
    async insertMemory() {
      memoryCount += 1;
      return { kind: "saved", count: memoryCount };
    },
    async search({ keywords, from, to, limit }) {
      // DB 처럼 낱말이 없으면 최신순, 있으면 맞은 낱말이 많은 순서로 준다.
      const hits = (t: FoundTurn) =>
        keywords.length === 0
          ? 1
          : keywords.filter((k) => has(`${t.userText} ${t.assistantText}`, k))
              .length;
      const found = turns
        .filter(
          (t) =>
            (from === undefined || t.askedAt >= from) &&
            (to === undefined || t.askedAt < to) &&
            hits(t) > 0,
        )
        .toSorted(
          (a, b) =>
            hits(b) - hits(a) || b.askedAt.getTime() - a.askedAt.getTime(),
        );
      return {
        turns: found.slice(0, limit),
        mode: "keyword",
        incomplete: false,
      };
    },
    getClient: () => ({
      name: "eval",
      search: async (_query, maxResults) =>
        [...(seed.search ?? [DEFAULT_RESULT])].slice(0, maxResults),
    }),
  };
}

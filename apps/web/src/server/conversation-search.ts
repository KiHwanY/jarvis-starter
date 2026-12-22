import "server-only";
import type { EmbeddingClient } from "@jarvis/llm";
import type { FoundTurn, SearchConversationsDeps } from "@jarvis/tools";

/** 임베딩할 때 사용자 글과 답에서 각각 앞부분만 쓴다. */
export const EMBED_TEXT_CHARS = 1_000;
/** 묶음 하나의 크기. Voyage 의 요청 1건 상한(1,000개, 12만 토큰)보다 훨씬 작다. */
export const BATCH_TURNS = 100;
export const BATCH_CHARS = 50_000;
/** 검색 1회에 색인할 묶음 수. */
export const MAX_BATCHES = 3;
/** 임베딩 호출을 모두 합친 시간. 툴 제한 8초 안에서 낱말 검색으로 바꿀 여유를 남긴다. */
const EMBEDDING_BUDGET_MS = 5_000;
/** 색인이 실패하면 이만큼 쉰다. 같은 글을 검색마다 다시 보내 일일 한도를 쓰는 것을 막는다. */
const INDEX_RETRY_MS = 10 * 60_000;

type SearchOptions = Parameters<SearchConversationsDeps["search"]>[0];
type SearchResult = Awaited<ReturnType<SearchConversationsDeps["search"]>>;
type Scope = Pick<SearchOptions, "userId" | "excludeConversationId">;

interface UnindexedTurn {
  questionId: string;
  answerId: string;
  userText: string;
  assistantText: string;
}

export interface ConversationSearchDeps {
  /** off 면 null. */
  getClient(): EmbeddingClient | null;
  dailyCharLimit: number;
  searchByKeywords(options: SearchOptions): Promise<FoundTurn[]>;
  searchByEmbedding(
    options: SearchOptions & { model: string; embedding: number[] },
  ): Promise<FoundTurn[]>;
  /** 최신순. */
  listUnindexed(
    options: Scope & { model: string; maxChars: number; limit: number },
  ): Promise<UnindexedTurn[]>;
  saveEmbeddings(
    userId: string,
    model: string,
    turns: { questionId: string; answerId: string; embedding: number[] }[],
  ): Promise<void>;
  reserveChars(
    userId: string,
    chars: number,
    limit: number,
  ): Promise<{ ok: boolean }>;
  /** 코드만 남긴다(질문·대화 글 금지). */
  log(line: string): void;
  /** 테스트용. 기본 EMBEDDING_BUDGET_MS. */
  budgetMs?: number;
  /** 테스트용. 기본 Date.now. */
  now?(): number;
}

class DailyLimitError extends Error {
  readonly code = "daily_limit";
}

const charCount = (text: string) => Array.from(text).length;

const toDocument = (turn: UnindexedTurn) =>
  `사용자: ${turn.userText}\n자비스: ${turn.assistantText}`;

interface Batch {
  turns: UnindexedTurn[];
  texts: string[];
  chars: number;
}

/** 순서를 지키며 묶음으로 나눈다. */
function toBatches(turns: readonly UnindexedTurn[]): Batch[] {
  const batches: Batch[] = [];
  for (const turn of turns) {
    const text = toDocument(turn);
    const chars = charCount(text);
    let batch = batches.at(-1);
    if (
      batch === undefined ||
      batch.turns.length >= BATCH_TURNS ||
      batch.chars + chars > BATCH_CHARS
    ) {
      batch = { turns: [], texts: [], chars: 0 };
      batches.push(batch);
    }
    batch.turns.push(turn);
    batch.texts.push(text);
    batch.chars += chars;
  }
  return batches;
}

/** 번갈아 넣고 같은 차례는 한 번만 둔다. */
function interleave(
  first: readonly FoundTurn[],
  second: readonly FoundTurn[],
  limit: number,
): FoundTurn[] {
  const merged = new Map<string, FoundTurn>();
  for (let i = 0; i < Math.max(first.length, second.length); i += 1) {
    for (const turn of [first[i], second[i]]) {
      if (turn === undefined) continue;
      const key = `${turn.askedAt.getTime()} ${turn.userText}`;
      if (!merged.has(key)) merged.set(key, turn);
    }
  }
  return [...merged.values()].slice(0, limit);
}

function errorCode(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  return "code" in error && typeof error.code === "string"
    ? error.code
    : error.name;
}

/**
 * 지난 대화 검색. 임베딩이 켜져 있으면 밀린 차례를 색인한 뒤 뜻이 가까운 순으로 찾고,
 * 꺼져 있거나 검색 문장을 임베딩하지 못하면 낱말 검색으로 바꾼다. 색인만 실패하면 이미 색인한
 * 차례에서 찾고, 빠진 최근 대화는 낱말 검색으로 보탠다.
 */
export function createConversationSearch(
  deps: ConversationSearchDeps,
): SearchConversationsDeps["search"] {
  const now = deps.now ?? Date.now;
  let indexAfter = 0;

  async function embed(
    client: EmbeddingClient,
    userId: string,
    input: { texts: string[]; chars: number; kind: "document" | "query" },
    signal: AbortSignal,
  ): Promise<number[][]> {
    signal.throwIfAborted();
    // 글을 보내기 전에 예약한다. 실패해도 되돌리지 않는다(보냈을 수 있다).
    const { ok } = await deps.reserveChars(
      userId,
      input.chars,
      deps.dailyCharLimit,
    );
    if (!ok) throw new DailyLimitError();
    return client.embed(input.texts, input.kind, signal);
  }

  /** 밀린 차례를 최신순으로 색인한다. 상한 때문에 남은 것이 있으면 true. */
  async function indexTurns(
    client: EmbeddingClient,
    scope: Scope,
    signal: AbortSignal,
  ): Promise<boolean> {
    const limit = MAX_BATCHES * BATCH_TURNS;
    const turns = await deps.listUnindexed({
      ...scope,
      model: client.model,
      maxChars: EMBED_TEXT_CHARS,
      limit: limit + 1, // 더 있는지 알려고 1개 더 읽는다.
    });
    const batches = toBatches(turns.slice(0, limit));
    for (const batch of batches.slice(0, MAX_BATCHES)) {
      const vectors = await embed(
        client,
        scope.userId,
        { texts: batch.texts, chars: batch.chars, kind: "document" },
        signal,
      );
      // 묶음마다 저장해 도중에 멈춰도 한 만큼은 남긴다.
      await deps.saveEmbeddings(
        scope.userId,
        client.model,
        batch.turns.flatMap(({ questionId, answerId }, i) => {
          const embedding = vectors[i];
          return embedding === undefined
            ? []
            : [{ questionId, answerId, embedding }];
        }),
      );
    }
    return turns.length > limit || batches.length > MAX_BATCHES;
  }

  async function searchByMeaning(
    client: EmbeddingClient,
    options: SearchOptions,
    userSignal: AbortSignal,
    budget: AbortSignal,
  ): Promise<SearchResult> {
    const signal = AbortSignal.any([userSignal, budget]);
    // 검색 문장이 실패하면 대화 글을 보낼 이유가 없어 먼저 한다.
    const [embedding] = await embed(
      client,
      options.userId,
      {
        texts: [options.query],
        chars: charCount(options.query),
        kind: "query",
      },
      signal,
    );
    if (embedding === undefined) throw new Error("query embedding is missing");
    const { userId, excludeConversationId } = options;
    let incomplete = true;
    let indexed = false;
    if (now() >= indexAfter) {
      try {
        incomplete = await indexTurns(
          client,
          { userId, excludeConversationId },
          signal,
        );
        indexed = true;
      } catch (error) {
        userSignal.throwIfAborted();
        indexAfter = now() + INDEX_RETRY_MS;
        deps.log(
          `[embedding] index stopped code=${budget.aborted ? "timeout" : errorCode(error)}`,
        );
      }
    }
    const [near, matched] = await Promise.all([
      deps.searchByEmbedding({ ...options, model: client.model, embedding }),
      indexed || options.keywords.length === 0
        ? []
        : deps.searchByKeywords(options),
    ]);
    const turns = interleave(near, matched, options.limit);
    return { turns, mode: "semantic", incomplete };
  }

  return async (options, signal) => {
    // "어제 무슨 얘기 했지"처럼 때만 물으면 뜻으로 고를 것이 없다. 최신순으로 보여 준다.
    const onlyPeriod =
      options.keywords.length === 0 &&
      (options.from !== undefined || options.to !== undefined);
    const client = onlyPeriod ? null : deps.getClient();
    if (client !== null) {
      const budget = AbortSignal.timeout(deps.budgetMs ?? EMBEDDING_BUDGET_MS);
      try {
        return await searchByMeaning(client, options, signal, budget);
      } catch (error) {
        signal.throwIfAborted(); // 사용자가 멈췄으면 더 찾지 않는다.
        deps.log(
          `[embedding] fallback code=${budget.aborted ? "timeout" : errorCode(error)}`,
        );
      }
    }
    return {
      turns: await deps.searchByKeywords(options),
      mode: "keyword",
      incomplete: false,
    };
  };
}

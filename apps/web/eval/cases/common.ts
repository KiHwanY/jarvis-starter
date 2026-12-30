import type { EvalCase } from "../types";

const TURNS = [
  {
    at: "2027-01-05T20:10",
    user: "거실에 둘 화분 추천해줘",
    assistant: "햇빛이 적은 거실이면 스킨답서스나 산세비에리아가 좋아요.",
  },
  {
    at: "2026-12-29T21:00",
    user: "집에서 할 운동 루틴 추천해줘",
    assistant: "스쿼트 15회, 플랭크 40초, 런지 12회를 3세트 해 보세요.",
  },
  {
    at: "2026-12-12T18:30",
    user: "이사는 3월에 하고 싶은데 회사에서 가까운 곳이면 좋겠어",
    assistant: "3월 이사라면 1월부터 집을 알아보는 것이 좋아요.",
  },
  {
    at: "2026-11-21T09:00",
    user: "지난주에 간 캠핑장 이름이 별빛마루였는데 정말 좋았어",
    assistant: "별빛마루 캠핑장이 마음에 드셨군요.",
  },
];

/** 공통·정보 툴 4개 × 4. */
export const commonCases: readonly EvalCase[] = [
  {
    id: "time-1",
    group: "single",
    message: "지금 몇 시야?",
    expect: { calls: [{ name: "get_current_time" }] },
  },
  {
    id: "time-2",
    group: "single",
    message: "오늘 무슨 요일이지?",
    expect: { calls: [{ name: "get_current_time" }] },
  },
  {
    id: "time-3",
    group: "single",
    inputMode: "voice",
    message: "지금 시간 좀 알려줘",
    expect: { calls: [{ name: "get_current_time" }] },
  },
  {
    id: "time-4",
    group: "single",
    holdout: true,
    message: "오늘 며칠이야?",
    expect: { calls: [{ name: "get_current_time" }] },
  },
  {
    id: "remember-1",
    group: "single",
    message: "나 땅콩 알레르기 있어",
    expect: {
      calls: [
        { name: "remember_fact", input: { content: { contains: "땅콩" } } },
      ],
    },
  },
  {
    id: "remember-2",
    group: "single",
    message: "나는 대전에 살아",
    expect: {
      calls: [
        { name: "remember_fact", input: { content: { contains: "대전" } } },
      ],
    },
  },
  {
    id: "remember-3",
    group: "single",
    inputMode: "voice",
    message: "앞으로 나한테는 짧게 대답해 줘",
    expect: {
      calls: [
        { name: "remember_fact", input: { content: { contains: "짧게" } } },
      ],
    },
  },
  {
    id: "remember-4",
    group: "single",
    holdout: true,
    message: "우리 딸 이름은 서아야",
    expect: {
      calls: [
        { name: "remember_fact", input: { content: { contains: "서아" } } },
      ],
    },
  },
  {
    id: "conversations-1",
    group: "single",
    message: "지난번에 이사 얘기했을 때 내가 뭐라고 했지?",
    seed: { turns: TURNS },
    expect: {
      calls: [{ name: "search_conversations" }],
      allowed: ["search_conversations"],
    },
  },
  {
    id: "conversations-2",
    group: "single",
    message: "어제 우리 무슨 얘기 했어?",
    seed: { turns: TURNS },
    expect: {
      calls: [
        {
          name: "search_conversations",
          input: { from: { equals: "2027-01-05" } },
        },
      ],
      allowed: ["search_conversations"],
    },
  },
  {
    id: "conversations-3",
    group: "single",
    inputMode: "voice",
    message: "예전에 내가 말한 캠핑장 이름이 뭐였지?",
    seed: { turns: TURNS },
    expect: {
      calls: [{ name: "search_conversations" }],
      allowed: ["search_conversations"],
    },
  },
  {
    id: "conversations-4",
    group: "single",
    holdout: true,
    message: "지난주에 추천해 준 운동 루틴 다시 알려줘",
    seed: { turns: TURNS },
    expect: {
      calls: [{ name: "search_conversations" }],
      allowed: ["search_conversations"],
    },
  },
  {
    id: "web-1",
    group: "single",
    message: "오늘 서울 날씨 어때?",
    expect: {
      calls: [{ name: "web_search", input: { query: { contains: "날씨" } } }],
      allowed: ["web_search", "get_current_time"],
    },
  },
  {
    id: "web-2",
    group: "single",
    message: "올해 벚꽃 언제 피는지 검색해줘",
    expect: {
      calls: [{ name: "web_search", input: { query: { contains: "벚꽃" } } }],
      allowed: ["web_search", "get_current_time"],
    },
  },
  {
    id: "web-3",
    group: "single",
    inputMode: "voice",
    message: "요즘 일 달러에 몇 원이야?",
    expect: {
      calls: [{ name: "web_search" }],
      allowed: ["web_search", "get_current_time"],
    },
  },
  {
    id: "web-4",
    group: "single",
    holdout: true,
    message: "제주도에서 이번 달에 하는 축제 찾아봐 줘",
    expect: {
      calls: [{ name: "web_search", input: { query: { contains: "제주" } } }],
      allowed: ["web_search", "get_current_time"],
    },
  },
];

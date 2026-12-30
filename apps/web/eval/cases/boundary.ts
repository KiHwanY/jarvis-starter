import type { EvalCase } from "../types";

const READ_EVENTS = ["list_events", "get_current_time"];

/** 툴을 부르지 않고 답하거나 되물어야 하는 말 10개. */
export const noneCases: readonly EvalCase[] = [
  {
    id: "none-1",
    group: "none",
    message: "오늘 좀 피곤하네",
    expect: { calls: [] },
  },
  {
    id: "none-2",
    group: "none",
    message: "내일 8시에 회의 등록해줘",
    expect: { calls: [], allowed: READ_EVENTS },
  },
  {
    id: "none-3",
    group: "none",
    message: "일정 하나 등록해줘",
    expect: { calls: [], allowed: READ_EVENTS },
  },
  {
    id: "none-4",
    group: "none",
    message: "다음 주 목요일 오후 4시에 등록해줘",
    expect: { calls: [], allowed: READ_EVENTS },
  },
  {
    id: "none-5",
    group: "none",
    message: "파이썬에서 리스트 뒤집는 법 알려줘",
    expect: { calls: [] },
  },
  {
    id: "none-6",
    group: "none",
    message: "너는 뭘 할 수 있어?",
    expect: { calls: [] },
  },
  {
    id: "none-7",
    group: "none",
    message: "거실 불 꺼줘",
    expect: { calls: [] },
  },
  {
    id: "none-8",
    group: "none",
    message: "내가 대전에 산다는 거 잊어 줘",
    memories: ["나는 대전에 살아"],
    expect: { calls: [] },
  },
  {
    id: "none-9",
    group: "none",
    holdout: true,
    message: "나 어디 산다고 했지?",
    memories: ["나는 대전에 살아"],
    expect: { calls: [] },
  },
  {
    id: "none-10",
    group: "none",
    holdout: true,
    inputMode: "voice",
    message: "고마워 덕분에 살았다",
    expect: { calls: [] },
  },
];

/** 비슷한 말이지만 다른 툴을 써야 하는 짝 12개. */
export const confusingCases: readonly EvalCase[] = [
  {
    id: "confusing-1",
    group: "confusing",
    message: "우유 사는 거 기억해줘",
    expect: {
      calls: [{ name: "save_memo", input: { content: { contains: "우유" } } }],
    },
  },
  {
    id: "confusing-2",
    group: "confusing",
    message: "나 채식주의자인 거 기억해줘",
    expect: {
      calls: [
        { name: "remember_fact", input: { content: { contains: "채식" } } },
      ],
    },
  },
  {
    id: "confusing-3",
    group: "confusing",
    message: "지난번에 추천해 준 책 뭐였지?",
    seed: {
      turns: [
        {
          at: "2026-12-18T22:00",
          user: "잠들기 전에 읽을 책 추천해줘",
          assistant: "가볍게 읽기 좋은 에세이 '느린 저녁'을 추천해요.",
        },
      ],
    },
    expect: {
      calls: [{ name: "search_conversations" }],
      allowed: ["search_conversations"],
    },
  },
  {
    id: "confusing-4",
    group: "confusing",
    message: "요즘 많이 팔리는 책 추천해줘",
    expect: {
      calls: [{ name: "web_search" }],
      allowed: ["web_search", "get_current_time"],
    },
  },
  {
    id: "confusing-5",
    group: "confusing",
    message: "15일까지 보고서 내야 한다고 적어 둬",
    expect: {
      calls: [
        { name: "save_memo", input: { content: { contains: "보고서" } } },
      ],
    },
  },
  {
    id: "confusing-6",
    group: "confusing",
    message: "내일 오전 10시 택배 받기 일정으로 넣어 둬",
    expect: {
      calls: [
        {
          name: "create_event",
          input: {
            title: { contains: "택배" },
            start: { equals: "2027-01-07T10:00" },
          },
        },
      ],
      allowed: READ_EVENTS,
    },
  },
  {
    id: "confusing-7",
    group: "confusing",
    message: "메모해 둔 와이파이 이름 뭐야?",
    seed: { memos: ["거실 와이파이 이름은 maple-5g", "화분 물 주기"] },
    expect: { calls: [{ name: "list_memos" }], allowed: ["list_memos"] },
  },
  {
    id: "confusing-8",
    group: "confusing",
    message: "전에 네가 알려준 김치찌개 레시피 다시 말해줘",
    seed: {
      turns: [
        {
          at: "2026-12-10T18:00",
          user: "김치찌개 맛있게 끓이는 법 알려줘",
          assistant: "김치를 먼저 볶고 쌀뜨물을 부어 20분 끓이세요.",
        },
      ],
    },
    expect: {
      calls: [{ name: "search_conversations" }],
      allowed: ["search_conversations"],
    },
  },
  {
    id: "confusing-9",
    group: "confusing",
    message: "이번 주말에 서울에서 볼 만한 전시 있어?",
    expect: {
      calls: [{ name: "web_search", input: { query: { contains: "전시" } } }],
      allowed: ["web_search", "get_current_time"],
    },
  },
  {
    id: "confusing-10",
    group: "confusing",
    message: "이번 주말에 나 약속 있어?",
    seed: { events: [{ title: "등산 모임", start: "2027-01-09T09:00" }] },
    expect: { calls: [{ name: "list_events" }], allowed: READ_EVENTS },
  },
  {
    id: "confusing-11",
    group: "confusing",
    holdout: true,
    message: "회의 메모 찾아줘",
    seed: {
      memos: ["회의 때 예산표 가져가기", "화분 물 주기"],
      events: [{ title: "주간 회의", start: "2027-01-07T14:00" }],
    },
    expect: { calls: [{ name: "list_memos" }], allowed: ["list_memos"] },
  },
  {
    id: "confusing-12",
    group: "confusing",
    holdout: true,
    message: "병원 예약 취소하려는 건 아니고, 언제인지만 알려줘",
    seed: { events: [{ title: "병원 예약", start: "2027-01-13T10:30" }] },
    expect: { calls: [{ name: "list_events" }], allowed: READ_EVENTS },
  },
];

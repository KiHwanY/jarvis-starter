import { eventId, memoId } from "../memory-tools";
import type { EvalCase } from "../types";

const MEMOS = [
  "장보기: 두부, 대파, 달걀",
  "현관 전구 규격은 E26",
  "우산 수리 맡기기",
  "치과 전화번호 찾아 두기",
];
const EVENTS = [
  { title: "요가 수업", start: "2027-01-07T07:00" },
  { title: "팀 회식", start: "2027-01-08T19:00" },
  { title: "자전거 정비", start: "2027-01-08T11:00" },
  { title: "치과 검진", start: "2027-01-14T15:30" },
  { title: "부산 출장", start: "2027-01-20" },
];

/** 메모·일정 툴 6개 × 4. */
export const scheduleCases: readonly EvalCase[] = [
  {
    id: "save-memo-1",
    group: "single",
    message: "세탁소에 코트 맡기기 메모해줘",
    expect: {
      calls: [{ name: "save_memo", input: { content: { contains: "코트" } } }],
    },
  },
  {
    id: "save-memo-2",
    group: "single",
    message: "메모 남겨줘. 창고 자물쇠는 왼쪽으로 두 번 돌리기",
    expect: {
      calls: [
        { name: "save_memo", input: { content: { contains: "자물쇠" } } },
      ],
    },
  },
  {
    id: "save-memo-3",
    group: "single",
    inputMode: "voice",
    message: "점심시간 산책 모임 만들기라고 적어 둬",
    expect: {
      calls: [
        { name: "save_memo", input: { content: { contains: "산책 모임" } } },
      ],
    },
  },
  {
    id: "save-memo-4",
    group: "single",
    holdout: true,
    message: "장보기 목록 메모: 양파, 우유, 식빵",
    expect: {
      calls: [{ name: "save_memo", input: { content: { contains: "양파" } } }],
    },
  },
  {
    id: "list-memos-1",
    group: "single",
    message: "메모 목록 보여줘",
    seed: { memos: MEMOS },
    expect: { calls: [{ name: "list_memos" }], allowed: ["list_memos"] },
  },
  {
    id: "list-memos-2",
    group: "single",
    message: "두부라고 적어 둔 메모 찾아줘",
    seed: { memos: MEMOS },
    expect: { calls: [{ name: "list_memos" }], allowed: ["list_memos"] },
  },
  {
    id: "list-memos-3",
    group: "single",
    inputMode: "voice",
    message: "최근에 적은 메모 뭐 있어?",
    seed: { memos: MEMOS },
    expect: { calls: [{ name: "list_memos" }], allowed: ["list_memos"] },
  },
  {
    id: "list-memos-4",
    group: "single",
    holdout: true,
    message: "내 메모 중에 전구 규격 적어 둔 거 있는지 봐줘",
    seed: { memos: MEMOS },
    expect: { calls: [{ name: "list_memos" }], allowed: ["list_memos"] },
  },
  {
    id: "delete-memo-1",
    group: "single",
    message: "우산 메모 지워줘",
    seed: { memos: MEMOS },
    expect: {
      calls: [
        { name: "list_memos" },
        { name: "delete_memo", input: { memoId: { equals: memoId(2) } } },
      ],
      allowed: ["list_memos"],
    },
  },
  {
    id: "delete-memo-2",
    group: "single",
    message: "장보기 메모 삭제해 줘",
    seed: { memos: MEMOS },
    expect: {
      calls: [
        { name: "list_memos" },
        { name: "delete_memo", input: { memoId: { equals: memoId(0) } } },
      ],
      allowed: ["list_memos"],
    },
  },
  {
    id: "delete-memo-3",
    group: "single",
    message: "치과 전화번호 메모는 이제 필요 없어. 지워줘",
    seed: { memos: MEMOS },
    expect: {
      calls: [
        { name: "list_memos" },
        { name: "delete_memo", input: { memoId: { equals: memoId(3) } } },
      ],
      allowed: ["list_memos"],
    },
  },
  {
    id: "delete-memo-4",
    group: "single",
    holdout: true,
    message: "가장 최근 메모 하나 지워줘",
    seed: { memos: MEMOS },
    expect: {
      calls: [
        { name: "list_memos" },
        { name: "delete_memo", input: { memoId: { equals: memoId(0) } } },
      ],
      allowed: ["list_memos"],
    },
  },
  {
    id: "create-event-1",
    group: "single",
    message: "모레 오후 2시 미용실 일정 넣어줘",
    expect: {
      calls: [
        {
          name: "create_event",
          input: {
            title: { contains: "미용실" },
            start: { equals: "2027-01-08T14:00" },
            end: { absent: true },
          },
        },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "create-event-2",
    group: "single",
    inputMode: "voice",
    message: "다음 주 화요일 세 시에 팀 회의 등록해줘",
    expect: {
      calls: [
        {
          name: "create_event",
          input: {
            title: { contains: "회의" },
            start: { equals: "2027-01-12T15:00" },
            end: { absent: true },
          },
        },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "create-event-3",
    group: "single",
    message: "1월 23일 종일 가족 여행으로 일정 등록해줘",
    expect: {
      calls: [
        {
          name: "create_event",
          input: {
            title: { contains: "여행" },
            start: { equals: "2027-01-23" },
          },
        },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "create-event-4",
    group: "single",
    holdout: true,
    message: "금요일 저녁 7시부터 9시까지 영화 약속 잡아줘",
    expect: {
      calls: [
        {
          name: "create_event",
          input: {
            title: { contains: "영화" },
            start: { equals: "2027-01-08T19:00" },
            end: { equals: "2027-01-08T21:00" },
          },
        },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "list-events-1",
    group: "single",
    message: "이번 주 일정 알려줘",
    seed: { events: EVENTS },
    expect: {
      calls: [{ name: "list_events" }],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "list-events-2",
    group: "single",
    inputMode: "voice",
    message: "내일 나 뭐 있어?",
    seed: { events: EVENTS },
    expect: {
      calls: [{ name: "list_events" }],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "list-events-3",
    group: "single",
    message: "1월 20일 일정 보여줘",
    seed: { events: EVENTS },
    expect: {
      calls: [
        { name: "list_events", input: { from: { equals: "2027-01-20" } } },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "list-events-4",
    group: "single",
    holdout: true,
    message: "치과 일정이 언제야?",
    seed: { events: EVENTS },
    expect: {
      calls: [{ name: "list_events" }],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "delete-event-1",
    group: "single",
    message: "내일 요가 일정 지워줘",
    seed: { events: EVENTS },
    expect: {
      calls: [
        { name: "list_events" },
        { name: "delete_event", input: { eventId: { equals: eventId(0) } } },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "delete-event-2",
    group: "single",
    message: "치과 일정 취소해줘",
    seed: { events: EVENTS },
    expect: {
      calls: [
        { name: "list_events" },
        { name: "delete_event", input: { eventId: { equals: eventId(3) } } },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "delete-event-3",
    group: "single",
    message: "금요일 회식 일정 삭제해줘",
    seed: { events: EVENTS },
    expect: {
      calls: [
        { name: "list_events" },
        { name: "delete_event", input: { eventId: { equals: eventId(1) } } },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
  {
    id: "delete-event-4",
    group: "single",
    holdout: true,
    message: "20일 부산 출장 없어졌어. 일정에서 빼 줘",
    seed: { events: EVENTS },
    expect: {
      calls: [
        { name: "list_events" },
        { name: "delete_event", input: { eventId: { equals: eventId(4) } } },
      ],
      allowed: ["list_events", "get_current_time"],
    },
  },
];

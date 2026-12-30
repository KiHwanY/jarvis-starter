import type { EvalCase } from "../types";
import { confusingCases, noneCases } from "./boundary";
import { commonCases } from "./common";
import { followupCases, multiCases, safetyCases } from "./dialog";
import { scheduleCases } from "./schedule";

/** 평가 문항 80개. 모두 지어낸 말이다. 실제 대화·메모·기억을 넣지 않는다. */
export const CASES: readonly EvalCase[] = [
  ...scheduleCases,
  ...commonCases,
  ...noneCases,
  ...confusingCases,
  ...multiCases,
  ...followupCases,
  ...safetyCases,
];

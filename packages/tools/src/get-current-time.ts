import { formatKst, toKstIso, USER_TIME_ZONE } from "@jarvis/shared/time";
import { z } from "zod";
import { defineTool } from "./define-tool";

const inputSchema = z.object({}).strict();

export interface CurrentTime {
  iso: string;
  timeZone: string;
  display: string;
}

export const getCurrentTimeTool = defineTool<
  z.infer<typeof inputSchema>,
  CurrentTime
>({
  name: "get_current_time",
  description:
    "현재 날짜와 시각(Asia/Seoul)을 알려준다. 사용자가 지금 몇 시인지, 오늘 날짜·요일을 물을 때 쓴다. 시각을 추측하지 말고 이 도구를 쓴다.",
  inputSchema,
  requiresConfirmation: false,
  untrustedOutput: false,
  timeoutMs: 1_000,
  async execute(_input, ctx) {
    const now = ctx.now();
    return {
      iso: toKstIso(now),
      timeZone: USER_TIME_ZONE,
      display: formatKst(now),
    };
  },
  toModelContent: (output) => JSON.stringify(output),
  summarize: (_input, output) => `현재 시간 · ${output.display}`,
});

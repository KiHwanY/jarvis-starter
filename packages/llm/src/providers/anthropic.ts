import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { LlmError, type LlmEvent, type LlmProvider } from "../types";

export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";
const DEFAULT_MAX_OUTPUT_TOKENS = 1024;

export interface AnthropicProviderOptions {
  client: Pick<Anthropic, "messages">;
  model: string;
}

/** SDK 에러를 코드만 담은 LlmError 로 바꾼다. 원문(헤더·키가 섞일 수 있음)은 버린다. */
function toLlmError(error: unknown, signal: AbortSignal): LlmError {
  if (error instanceof LlmError) return error;
  if (signal.aborted || error instanceof Anthropic.APIUserAbortError) {
    return new LlmError("aborted");
  }
  if (error instanceof Anthropic.RateLimitError)
    return new LlmError("rate_limited");
  return new LlmError("upstream");
}

export function createAnthropicProvider({
  client,
  model,
}: AnthropicProviderOptions): LlmProvider {
  return {
    name: "anthropic",
    async *streamChat(messages, opts): AsyncIterable<LlmEvent> {
      try {
        const stream = client.messages.stream(
          {
            model,
            max_tokens: opts.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
            system: opts.system,
            messages: messages.map(
              (m): Anthropic.MessageParam => ({
                role: m.role,
                content: m.content,
              }),
            ),
            // 짧은 대화형 답변: 첫 토큰 지연을 줄이려고 effort 를 낮춘다(Haiku 5.5 기본은 medium).
            output_config: { effort: "low" },
          },
          { signal: opts.signal },
        );
        for await (const event of stream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            yield { type: "delta", text: event.delta.text };
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          throw new LlmError("upstream");
        }
        yield {
          type: "done",
          usage: {
            inputTokens: final.usage.input_tokens,
            outputTokens: final.usage.output_tokens,
          },
          model: final.model,
        };
      } catch (error) {
        throw toLlmError(error, opts.signal);
      }
    },
  };
}

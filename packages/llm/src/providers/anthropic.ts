import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  type AssistantToolTurn,
  isToolTurn,
  LlmError,
  type LlmEvent,
  type LlmMessage,
  type LlmProvider,
  type StopReason,
  type ToolCall,
  type ToolSpec,
} from "../types";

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

/**
 * providerData 로 받은 원본 content 블록인지 확인한다. 이 공급자가 직접 만든 값(final.content)만
 * 여기로 돌아오므로 구조만 확인한다. 아니면 text·toolCalls 로 재구성한다.
 */
function isContentBlocks(
  value: unknown,
): value is Anthropic.ContentBlockParam[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (block: unknown) =>
        typeof block === "object" &&
        block !== null &&
        "type" in block &&
        typeof block.type === "string",
    )
  );
}

function toolTurnContent(
  turn: AssistantToolTurn,
): Anthropic.ContentBlockParam[] {
  // thinking 블록(서명 포함)을 버리면 다음 요청이 400 이 되므로 원본을 그대로 재생한다.
  if (isContentBlocks(turn.providerData)) return turn.providerData;
  const blocks: Anthropic.ContentBlockParam[] = [];
  if (turn.text !== "") blocks.push({ type: "text", text: turn.text });
  for (const call of turn.toolCalls) {
    blocks.push({
      type: "tool_use",
      id: call.id,
      name: call.name,
      input: call.input,
    });
  }
  return blocks;
}

function toMessageParam(message: LlmMessage): Anthropic.MessageParam {
  if (message.role === "tool") {
    return {
      role: "user",
      content: message.results.map(
        (r): Anthropic.ToolResultBlockParam => ({
          type: "tool_result",
          tool_use_id: r.toolCallId,
          content: r.content,
          is_error: r.isError,
        }),
      ),
    };
  }
  if (isToolTurn(message)) {
    return { role: "assistant", content: toolTurnContent(message) };
  }
  return { role: message.role, content: message.content };
}

/** 기억을 마지막 사용자 메시지(툴 결과 제외) 맨 앞의 별도 텍스트 블록으로 넣는다. */
function toMessageParams(
  messages: readonly LlmMessage[],
  memory: string | undefined,
): Anthropic.MessageParam[] {
  const params = messages.map(toMessageParam);
  if (memory === undefined) return params;
  const index = messages.findLastIndex((m) => m.role === "user");
  const last = messages[index];
  if (last?.role !== "user") return params;
  params[index] = {
    role: "user",
    content: [
      { type: "text", text: memory },
      { type: "text", text: last.content },
    ],
  };
  return params;
}

function toTool(spec: ToolSpec): Anthropic.Tool {
  return {
    name: spec.name,
    description: spec.description,
    input_schema: { ...spec.inputSchema, type: "object" },
  };
}

function toStopReason(reason: Anthropic.StopReason | null): StopReason {
  if (reason === "tool_use") return "tool_use";
  if (reason === "max_tokens") return "max_tokens";
  return "end";
}

export function createAnthropicProvider({
  client,
  model,
}: AnthropicProviderOptions): LlmProvider {
  return {
    name: "anthropic",
    async *streamChat(messages, opts): AsyncIterable<LlmEvent> {
      try {
        const tools = opts.tools ?? [];
        const stream = client.messages.stream(
          {
            model,
            max_tokens: opts.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
            system: opts.system,
            messages: toMessageParams(messages, opts.memory),
            ...(tools.length > 0
              ? {
                  tools: tools.map(toTool),
                  tool_choice: { type: opts.toolChoice ?? "auto" },
                }
              : {}),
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
          } else if (
            event.type === "content_block_start" &&
            event.content_block.type === "tool_use"
          ) {
            yield {
              type: "tool_call_start",
              id: event.content_block.id,
              name: event.content_block.name,
            };
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          throw new LlmError("upstream");
        }
        const toolCalls: ToolCall[] = final.content.flatMap((block) =>
          block.type === "tool_use"
            ? [{ id: block.id, name: block.name, input: block.input }]
            : [],
        );
        yield {
          type: "done",
          usage: {
            inputTokens: final.usage.input_tokens,
            outputTokens: final.usage.output_tokens,
          },
          model: final.model,
          stopReason: toStopReason(final.stop_reason),
          toolCalls,
          ...(toolCalls.length > 0 ? { providerData: final.content } : {}),
        };
      } catch (error) {
        throw toLlmError(error, opts.signal);
      }
    },
  };
}

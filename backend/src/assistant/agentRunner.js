import { llmGateway } from '../llm/gateway.js';
import { toolRegistry } from '../tools/registry.js';
import { registerBuiltinTools } from '../tools/builtinTools.js';

registerBuiltinTools(toolRegistry);

const MAX_TOOL_ITERATIONS = 5;

export async function runAssistantTurn({
  messages,
  provider,
  registry = toolRegistry,
  gateway = llmGateway,
}) {
  const workingMessages = [...messages];
  const toolDefinitions = registry.getDefinitions();
  const toolsUsed = [];

  let lastResult = null;

  for (let step = 0; step < MAX_TOOL_ITERATIONS; step += 1) {
    const result = await gateway.generate({
      provider,
      messages: workingMessages,
      tools: toolDefinitions,
    });
    lastResult = result;

    if (!result.toolCalls || result.toolCalls.length === 0 || result.isFallback) {
      return {
        ...result,
        toolsUsed,
      };
    }

    workingMessages.push({
      role: 'assistant',
      content: result.content || '',
      toolCalls: result.toolCalls,
      rawParts: result.rawParts,
    });

    for (const tc of result.toolCalls) {
      const execution = await registry.execute(tc.name, tc.arguments);
      toolsUsed.push({
        name: tc.name,
        ok: execution.ok,
        durationMs: execution.durationMs,
        error: execution.error || null,
      });

      workingMessages.push({
        role: 'tool',
        toolCallId: tc.id,
        toolName: tc.name,
        content: JSON.stringify(
          execution.ok ? { ok: true, result: execution.result } : { ok: false, error: execution.error }
        ),
      });
    }
  }

  return {
    provider: lastResult?.provider || 'fallback',
    model: lastResult?.model || 'none',
    content:
      lastResult?.content ||
      'I reached the maximum number of tool steps for this request. Please try rephrasing.',
    usage: lastResult?.usage || null,
    latencyMs: lastResult?.latencyMs || 0,
    failoverUsed: Boolean(lastResult?.failoverUsed),
    isFallback: Boolean(lastResult?.isFallback),
    attempts: lastResult?.attempts || [],
    toolsUsed,
  };
}

import { ReasoningEffort } from './chat-sessions';

export type OpenRouterPlugin = {
  id: string;
  pdf?: {
    engine: 'pdf-text' | 'mistral-ocr' | 'native';
  };
};

export interface StreamChatCompletionOptions {
  apiKey: string;
  modelId: string;
  messages: unknown[];
  systemPrompt?: string;
  webSearchEnabled?: boolean;
  reasoningEffort?: ReasoningEffort | '';
  plugins?: OpenRouterPlugin[];
  signal?: AbortSignal;
  onTextChunk: (text: string) => void;
  onReasoningChunk?: (reasoning: string) => void;
  onUsage?: (usage: unknown) => void;
}

export async function streamChatCompletion({
  apiKey,
  modelId,
  messages,
  systemPrompt,
  webSearchEnabled,
  reasoningEffort,
  plugins,
  signal,
  onTextChunk,
  onReasoningChunk,
  onUsage,
}: StreamChatCompletionOptions): Promise<void> {
  const response = await fetch('/api/openrouter/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-openrouter-api-key': apiKey.trim(),
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        ...(systemPrompt?.trim()
          ? [{ role: 'system', content: systemPrompt.trim() }]
          : []),
        ...messages,
      ],
      stream: true,
      ...(webSearchEnabled ? { tools: [{ type: 'openrouter:web_search' }] } : {}),
      ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
      ...(plugins?.length ? { plugins } : {}),
    }),
    signal,
  });

  if (!response.ok) {
    let errorDetail = '';
    try {
      const errJson = await response.json();
      errorDetail = errJson?.error?.message || errJson?.error || '';
    } catch {
      // Ignore JSON parse error
    }
    throw new Error(errorDetail || `Request failed with status ${response.status}`);
  }

  if (!response.body) {
    throw new Error('Response body is empty.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bufferedChunk = '';

  let pendingText = '';
  let pendingReasoning = '';
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const flushBuffer = () => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (pendingReasoning && onReasoningChunk) {
      const r = pendingReasoning;
      pendingReasoning = '';
      onReasoningChunk(r);
    }
    if (pendingText) {
      const t = pendingText;
      pendingText = '';
      onTextChunk(t);
    }
  };

  const scheduleFlush = () => {
    if (!flushTimer) {
      flushTimer = setTimeout(flushBuffer, 30);
    }
  };

  const processChunk = (chunkStr: string) => {
    const events = chunkStr.split(/\r?\n\r?\n/);
    const remainder = events.pop() ?? '';

    for (const event of events) {
      const trimmed = event.trim();
      if (!trimmed) continue;

      const dataLines = trimmed
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim());

      for (const line of dataLines) {
        if (!line || line === '[DONE]') continue;

        let parsed: {
          error?: { message?: string } | string;
          choices?: Array<{
            delta?: {
              reasoning?: string;
              reasoning_content?: string;
              content?: string;
            };
          }>;
          usage?: unknown;
        };
        try {
          parsed = JSON.parse(line);
        } catch {
          // Ignore malformed or non-JSON SSE data payloads
          continue;
        }

        if (parsed.error) {
          const message =
            typeof parsed.error === 'string'
              ? parsed.error
              : parsed.error.message || 'Upstream OpenRouter stream error.';
          throw new Error(message);
        }

        const delta = parsed.choices?.[0]?.delta;
        const reasoning = delta?.reasoning || delta?.reasoning_content;
        const content = delta?.content;

        if (reasoning && onReasoningChunk) {
          pendingReasoning += reasoning;
          scheduleFlush();
        }
        if (content) {
          pendingText += content;
          scheduleFlush();
        }
        if (parsed.usage && onUsage) {
          flushBuffer();
          onUsage(parsed.usage);
        }
      }
    }
    return remainder;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bufferedChunk = processChunk(bufferedChunk + decoder.decode(value, { stream: true }));
    }

    const finalChunk = bufferedChunk + decoder.decode();
    if (finalChunk.trim()) {
      processChunk(`${finalChunk}\n\n`);
    }
  } finally {
    flushBuffer();
  }
}

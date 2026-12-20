import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface AssistantMessage {
  role: 'assistant';
  content: string | null;
  tool_calls?: ToolCall[];
}

export interface SystemMessage {
  role: 'system';
  content: string;
}

export interface UserMessage {
  role: 'user';
  content: string;
}

export interface ToolMessage {
  role: 'tool';
  tool_call_id: string;
  content: string;
}

export type ChatMessage = SystemMessage | UserMessage | AssistantMessage | ToolMessage;

export interface ToolDef {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LlmCallRecord {
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cost: number;
  latencyMs: number;
}

export interface ChatResult {
  message: AssistantMessage;
  record: LlmCallRecord;
}

export type ToolChoice =
  | 'auto'
  | 'none'
  | 'required'
  | { type: 'function'; function: { name: string } };

export interface ChatOptions {
  toolChoice?: ToolChoice;
}

export interface Llm {
  chat(messages: ChatMessage[], tools: ToolDef[], options?: ChatOptions): Promise<ChatResult>;
}

export interface LlmClientOptions {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: AssistantMessage }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    cost?: number;
  };
}

export function loadDotEnv(path = '.env'): void {
  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class LlmClient implements Llm {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchImpl: typeof fetch;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly timeoutMs: number;

  constructor(options: LlmClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? process.env.PROVENBUG_BASE_URL ?? 'https://api.fireworks.ai/inference/v1').replace(/\/+$/, '');
    this.apiKey = options.apiKey ?? process.env.FIREWORKS_API_KEY ?? '';
    this.model = options.model ?? process.env.PROVENBUG_MODEL ?? 'auto';
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.maxRetries = options.maxRetries ?? 3;
    this.retryDelayMs = options.retryDelayMs ?? 500;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  async chat(messages: ChatMessage[], tools: ToolDef[], options: ChatOptions = {}): Promise<ChatResult> {
    if (!this.apiKey) {
      throw new Error('FIREWORKS_API_KEY is required to call the model');
    }

    const payload = {
      model: this.model,
      messages,
      tools,
      tool_choice: options.toolChoice ?? 'auto',
      temperature: 0,
    };
    // A stalled request keeps stalling when resent unchanged, because the same prompt is routed
    // to the same replica. A fresh `user` value after a failed attempt gets it routed elsewhere.
    let retryUser: string | undefined;

    for (let attempt = 0; ; attempt++) {
      const body = JSON.stringify(retryUser ? { ...payload, user: retryUser } : payload);
      const started = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.apiKey}`,
          },
          body,
          signal: controller.signal,
        });
      } catch (error) {
        clearTimeout(timer);
        if (attempt < this.maxRetries) {
          retryUser = `provenbug-retry-${randomUUID()}`;
          await sleep(this.retryDelayMs * 2 ** attempt);
          continue;
        }
        throw error;
      }
      clearTimeout(timer);

      if (response.status === 429 || response.status >= 500) {
        const text = await response.text();
        if (attempt < this.maxRetries) {
          const retryAfter = Number(response.headers.get('retry-after'));
          const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : this.retryDelayMs * 2 ** attempt;
          await sleep(delay);
          continue;
        }
        throw new Error(`LLM request failed (${response.status}): ${text}`);
      }

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`LLM request failed (${response.status}): ${text}`);
      }

      const data = (await response.json()) as ChatCompletionResponse;
      const message = data.choices?.[0]?.message;
      if (!message) {
        throw new Error('LLM response did not include a message');
      }

      const promptTokens = data.usage?.prompt_tokens ?? 0;
      const completionTokens = data.usage?.completion_tokens ?? 0;
      const latencyMs = Date.now() - started;
      const record: LlmCallRecord = {
        model: data.model ?? this.model,
        promptTokens,
        completionTokens,
        totalTokens: data.usage?.total_tokens ?? promptTokens + completionTokens,
        cost: Number(data.usage?.cost ?? 0),
        latencyMs,
      };
      return {
        message: {
          role: 'assistant',
          content: message.content ?? null,
          tool_calls: message.tool_calls,
        },
        record,
      };
    }
  }
}

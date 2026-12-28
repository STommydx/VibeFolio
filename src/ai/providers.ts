import type { AIProviderConfig, AIProviderId } from '../types/career';

export const DEFAULT_MODELS: Record<AIProviderId, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
  gemini: 'gemini-2.5-flash',
  custom: 'llama-3.3-70b-instruct',
};

export const ANTHROPIC_VERSION = '2023-06-01';

export interface ProviderRequestOptions {
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface CallByokLlmOptions extends ProviderRequestOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export interface ProviderRequestSpec {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function normalizeCustomBaseUrl(baseUrl: string | undefined): string {
  const trimmed = baseUrl?.trim() ?? '';
  if (!trimmed) {
    throw new Error('Custom provider requires a baseUrl (e.g., https://openrouter.ai/api/v1).');
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('Custom provider baseUrl must start with http:// or https://.');
  }
  const stripped = trimmed.replace(/\/+$/, '');
  if (stripped.endsWith('/chat/completions')) {
    return stripped;
  }
  return `${stripped}/chat/completions`;
}

/**
 * Builds a browser-direct HTTP request specification for OpenAI, Anthropic,
 * Google Gemini, or a Custom OpenAI-compatible endpoint.
 * API keys stay strictly in browser-to-provider requests and never hit VibeFolio's backend.
 */
export function buildProviderRequest(
  config: AIProviderConfig,
  systemPrompt: string,
  userPrompt: string,
  options: ProviderRequestOptions = {}
): ProviderRequestSpec {
  const apiKey = config.apiKey?.trim() ?? '';
  const model = config.model?.trim() || DEFAULT_MODELS[config.provider];
  const temperature = options.temperature ?? 0.2;
  const maxTokens = options.maxTokens ?? 4096;

  if (config.provider !== 'custom' && !apiKey) {
    throw new Error(`An API key is required for provider "${config.provider}".`);
  }

  switch (config.provider) {
    case 'openai': {
      const body: Record<string, unknown> = {
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      };
      if (options.jsonMode) {
        body.response_format = { type: 'json_object' };
      }
      return {
        url: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body,
      };
    }

    case 'anthropic': {
      return {
        url: 'https://api.anthropic.com/v1/messages',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: {
          model,
          max_tokens: maxTokens,
          temperature,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        },
      };
    }

    case 'gemini': {
      const generationConfig: Record<string, unknown> = {
        temperature,
        maxOutputTokens: maxTokens,
      };
      if (options.jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: {
          system_instruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig,
        },
      };
    }

    case 'custom': {
      const url = normalizeCustomBaseUrl(config.baseUrl);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const body: Record<string, unknown> = {
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      };
      return {
        url,
        method: 'POST',
        headers,
        body,
      };
    }

    default: {
      const exhaustive: never = config.provider;
      throw new Error(`Unsupported AI provider: ${String(exhaustive)}`);
    }
  }
}

function parseProviderResponseText(provider: AIProviderId, payload: unknown): string {
  if (!payload || typeof payload !== 'object') {
    throw new Error(`Provider "${provider}" returned an empty or non-object JSON payload.`);
  }
  const obj = payload as Record<string, unknown>;

  if (provider === 'anthropic') {
    const content = obj.content;
    if (Array.isArray(content)) {
      const text = content
        .filter(
          (block): block is { type: string; text: string } =>
            Boolean(block) &&
            typeof block === 'object' &&
            (block as Record<string, unknown>).type === 'text' &&
            typeof (block as Record<string, unknown>).text === 'string'
        )
        .map((block) => block.text)
        .join('');
      if (text.trim()) {
        return text;
      }
    }
    throw new Error('Anthropic response did not contain any text content blocks.');
  }

  if (provider === 'gemini') {
    const candidates = obj.candidates;
    if (Array.isArray(candidates) && candidates.length > 0) {
      const first = candidates[0] as Record<string, unknown>;
      const content = first?.content as Record<string, unknown> | undefined;
      const parts = content?.parts;
      if (Array.isArray(parts)) {
        const text = parts
          .filter(
            (part): part is { text: string } =>
              Boolean(part) &&
              typeof part === 'object' &&
              typeof (part as Record<string, unknown>).text === 'string'
          )
          .map((part) => part.text)
          .join('');
        if (text.trim()) {
          return text;
        }
      }
    }
    throw new Error('Gemini response did not contain any candidate text parts.');
  }

  // OpenAI & Custom OpenAI-compatible
  const choices = obj.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown>;
    const message = first?.message as Record<string, unknown> | undefined;
    const content = message?.content;
    if (typeof content === 'string' && content.trim()) {
      return content;
    }
    if (Array.isArray(content)) {
      const joined = content
        .filter(
          (part): part is { text: string } =>
            Boolean(part) &&
            typeof part === 'object' &&
            typeof (part as Record<string, unknown>).text === 'string'
        )
        .map((part) => part.text)
        .join('');
      if (joined.trim()) {
        return joined;
      }
    }
  }
  throw new Error(`Provider "${provider}" response did not contain choices[0].message.content.`);
}

/**
 * Executes a browser-direct LLM completion call using the user's BYOK configuration.
 */
export async function callByokLlm(
  config: AIProviderConfig,
  systemPrompt: string,
  userPrompt: string,
  options: CallByokLlmOptions = {}
): Promise<string> {
  const spec = buildProviderRequest(config, systemPrompt, userPrompt, options);
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  if (typeof fetchFn !== 'function') {
    throw new Error('Fetch API is not available in this environment.');
  }

  const response = await fetchFn(spec.url, {
    method: spec.method,
    headers: spec.headers,
    body: JSON.stringify(spec.body),
    signal: options.signal,
  });

  if (!response.ok) {
    let errorSnippet = '';
    try {
      const errText = await response.text();
      errorSnippet = errText.slice(0, 300).replace(/\s+/g, ' ').trim();
    } catch {
      // Ignore secondary read failure
    }
    throw new Error(
      `BYOK LLM request to ${config.provider} failed (HTTP ${response.status})${errorSnippet ? `: ${errorSnippet}` : ''}`
    );
  }

  const data: unknown = await response.json();
  return parseProviderResponseText(config.provider, data);
}

/**
 * Scans `text` for the first balanced JSON object `{...}` or array `[...]`,
 * respecting quoted strings and backslash escapes.
 */
function findBalancedJsonSubstring(text: string): string | null {
  for (let start = 0; start < text.length; start++) {
    const ch = text[start];
    if (ch !== '{' && ch !== '[') {
      continue;
    }

    const stack: string[] = [ch === '{' ? '}' : ']'];
    let inString = false;
    let escaped = false;

    for (let i = start + 1; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (c === '\\') {
          escaped = true;
        } else if (c === '"') {
          inString = false;
        }
        continue;
      }

      if (c === '"') {
        inString = true;
      } else if (c === '{') {
        stack.push('}');
      } else if (c === '[') {
        stack.push(']');
      } else if (c === '}' || c === ']') {
        const expected = stack[stack.length - 1];
        if (c !== expected) {
          break;
        }
        stack.pop();
        if (stack.length === 0) {
          return text.slice(start, i + 1);
        }
      }
    }
  }
  return null;
}

/**
 * Extracts and parses a JSON value from raw LLM output, handling raw JSON,
 * markdown fenced code blocks (```json ... ```), and prose-wrapped JSON payloads.
 */
export function extractJsonFromLlm(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('LLM returned an empty response when JSON was expected.');
  }

  // 1. Direct JSON parse
  try {
    return JSON.parse(trimmed);
  } catch {
    // Continue to fallback extraction strategies
  }

  // 2. Markdown code fence extraction (prefer ```json blocks, then generic ```)
  const fenceRegex = /```(?:json|JSON)?\s*\n?([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    const candidate = match[1]?.trim();
    if (!candidate) continue;
    try {
      return JSON.parse(candidate);
    } catch {
      const nested = findBalancedJsonSubstring(candidate);
      if (nested) {
        try {
          return JSON.parse(nested);
        } catch {
          // Try next block
        }
      }
    }
  }

  // 3. Balanced JSON object/array anywhere in prose
  const balanced = findBalancedJsonSubstring(trimmed);
  if (balanced) {
    try {
      return JSON.parse(balanced);
    } catch {
      // Fall through to error
    }
  }

  throw new Error('Could not extract valid JSON from LLM response.');
}

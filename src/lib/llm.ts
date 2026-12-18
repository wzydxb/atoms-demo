import { CustomLlmConfig } from "./types";

export interface ResolvedLlmConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  source: "custom" | "env" | "missing";
}

export function resolveLlmConfig(custom?: CustomLlmConfig): ResolvedLlmConfig {
  const customKey = custom?.apiKey?.trim();
  const envKey = process.env.OPENAI_API_KEY?.trim();

  const apiKey = customKey || envKey || "";
  const rawBase =
    custom?.baseUrl?.trim() ||
    process.env.OPENAI_BASE_URL?.trim() ||
    "https://api.deepseek.com/v1";
  const baseUrl = rawBase.replace(/\/+$/, "");
  const model =
    custom?.model?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "deepseek-chat";

  return {
    apiKey,
    baseUrl,
    model,
    source: customKey ? "custom" : envKey ? "env" : "missing",
  };
}

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function completeChat(
  messages: LlmMessage[],
  config: ResolvedLlmConfig,
  options?: { temperature?: number; maxTokens?: number; signal?: AbortSignal }
): Promise<string> {
  if (!config.apiKey) {
    throw new Error(
      "LLM API Key is not configured. Click 'API Settings' in the top bar or set OPENAI_API_KEY in .env.local."
    );
  }

  const endpoint = config.baseUrl.endsWith("/chat/completions")
    ? config.baseUrl
    : `${config.baseUrl}/chat/completions`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options?.temperature ?? 0.5,
      max_tokens: options?.maxTokens ?? 4096,
      stream: false,
    }),
    signal: options?.signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API error (${res.status}): ${errText.slice(0, 280)}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}

export async function streamChat(
  messages: LlmMessage[],
  config: ResolvedLlmConfig,
  onDelta: (chunk: string, fullSoFar: string) => void,
  options?: { temperature?: number; maxTokens?: number; signal?: AbortSignal }
): Promise<string> {
  if (!config.apiKey) {
    throw new Error(
      "LLM API Key is not configured. Click 'API Settings' in the top bar or set OPENAI_API_KEY in .env.local."
    );
  }

  const endpoint = config.baseUrl.endsWith("/chat/completions")
    ? config.baseUrl
    : `${config.baseUrl}/chat/completions`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options?.temperature ?? 0.4,
      max_tokens: options?.maxTokens ?? 8192,
      stream: true,
    }),
    signal: options?.signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM stream error (${res.status}): ${errText.slice(0, 280)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") continue;
      try {
        const parsed = JSON.parse(payload);
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          fullText += delta;
          onDelta(delta, fullText);
        }
      } catch {
        // Ignore non-JSON keepalive lines
      }
    }
  }

  return fullText;
}

export function extractJsonObject<T>(raw: string, fallback: T): T {
  try {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : raw.trim();
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
    }
    return JSON.parse(candidate) as T;
  } catch {
    return fallback;
  }
}

export function parseXmlFileBlocks(raw: string): {
  summary: string;
  versionTitle: string;
  highlights: string[];
  files: Record<string, string>;
} {
  const files: Record<string, string> = {};
  const fileRegex = /<file\s+path=["']([^"']+)["'][^>]*>([\s\S]*?)<\/file>/gi;
  let match: RegExpExecArray | null;

  while ((match = fileRegex.exec(raw)) !== null) {
    const filePath = match[1].trim().replace(/^\/+/, "");
    let content = match[2];
    // Strip accidental markdown fence inside <file> if model wrapped it
    content = content.replace(/^\s*```[a-zA-Z]*\n/, "").replace(/\n```\s*$/, "");
    files[filePath] = content.trim() + "\n";
  }

  // Fallback if model emitted a single ```tsx code block without <file> tags
  if (Object.keys(files).length === 0) {
    const codeFence = raw.match(/```(?:tsx|jsx|typescript|javascript)\s*([\s\S]*?)```/i);
    if (codeFence && codeFence[1].includes("export default")) {
      files["src/App.tsx"] = codeFence[1].trim() + "\n";
    }
  }

  const summaryMatch = raw.match(/<summary>([\s\S]*?)<\/summary>/i);
  const titleMatch = raw.match(/<version_title>([\s\S]*?)<\/version_title>/i);
  const highlightsMatch = raw.match(/<highlights>([\s\S]*?)<\/highlights>/i);

  const summary = summaryMatch
    ? summaryMatch[1].trim()
    : "Implemented interactive React components and updated live preview.";
  const versionTitle = titleMatch
    ? titleMatch[1].trim()
    : "Updated Application Build";
  const highlights = highlightsMatch
    ? highlightsMatch[1]
        .split("\n")
        .map((s) => s.replace(/^[-*•\d.)\s]+/, "").trim())
        .filter(Boolean)
        .slice(0, 4)
    : Object.keys(files).map((p) => `Updated ${p}`);

  return { summary, versionTitle, highlights, files };
}

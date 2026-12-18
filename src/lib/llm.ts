import { CustomLlmConfig } from "./types";
import { isIgnoredEntryBoilerplate } from "./code-validator";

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
  let model =
    custom?.model?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "glm-4-air-250414";

  // Automatically upgrade legacy Zhipu 9B flash ID to high-capability glm-4-air-250414 (with free fallback on quota error)
  if (baseUrl.includes("bigmodel.cn") && model === "glm-4-flash") {
    model = "glm-4-air-250414";
  }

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

  let res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options?.temperature ?? 0.5,
      max_tokens: options?.maxTokens ?? 4095,
      stream: false,
    }),
    signal: options?.signal,
  });

  // Seamless fallback to unlimited free glm-4-flash-250414 if Zhipu Air gift quota ever exhausts
  if (
    !res.ok &&
    config.baseUrl.includes("bigmodel.cn") &&
    config.model !== "glm-4-flash-250414"
  ) {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: "glm-4-flash-250414",
        messages,
        temperature: options?.temperature ?? 0.5,
        max_tokens: options?.maxTokens ?? 4095,
        stream: false,
      }),
      signal: options?.signal,
    });
  }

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

  let res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options?.temperature ?? 0.4,
      max_tokens: Math.min(options?.maxTokens ?? 4095, 4095),
      stream: true,
    }),
    signal: options?.signal,
  });

  if (
    !res.ok &&
    config.baseUrl.includes("bigmodel.cn") &&
    config.model !== "glm-4-flash-250414"
  ) {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: "glm-4-flash-250414",
        messages,
        temperature: options?.temperature ?? 0.4,
        max_tokens: Math.min(options?.maxTokens ?? 4095, 4095),
        stream: true,
      }),
      signal: options?.signal,
    });
  }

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

export function parseXmlFileBlocks(
  raw: string,
  existingFiles?: Record<string, string>
): {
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
    if (isIgnoredEntryBoilerplate(filePath)) continue;
    let content = match[2];
    content = content
      .replace(/^\s*```[a-zA-Z]*\n/, "")
      .replace(/\n```\s*$/, "");
    files[filePath] = content.trim() + "\n";
  }

  // Safe fallback if model emitted a single ```tsx code block without <file> tags
  if (Object.keys(files).length === 0) {
    const codeFence = raw.match(
      /```(?:tsx|jsx|typescript|javascript)\s*([\s\S]*?)```/i
    );
    if (codeFence && codeFence[1].includes("export ")) {
      const code = codeFence[1].trim() + "\n";
      const definesApp =
        /(?:function|const|class)\s+App\b/.test(code) ||
        !existingFiles ||
        Object.keys(existingFiles).length === 0;

      if (definesApp) {
        files["src/App.tsx"] = code;
      } else if (existingFiles) {
        // Match component name against existing file basename so we never clobber src/App.tsx!
        const matchedExisting = Object.keys(existingFiles).find((p) => {
          const base = p
            .split("/")
            .pop()
            ?.replace(/\.(tsx|ts|jsx|js)$/, "");
          return (
            base &&
            base !== "App" &&
            new RegExp(`(?:function|const|class)\\s+${base}\\b`).test(code)
          );
        });
        if (matchedExisting) {
          files[matchedExisting] = code;
        }
      }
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
